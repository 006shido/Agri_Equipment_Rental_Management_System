import express from 'express';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {mkdirSync,openSync,existsSync} from 'node:fs';
import {createApp} from './backend/src/app.js';

const root=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT)||3001;
process.env.AUTH_MODE='custom';
process.env.ALLOWED_ORIGINS=`http://127.0.0.1:${port},http://localhost:${port}`;
process.env.AGRIVISION_URL='http://127.0.0.1:8000';
process.env.SPEECH_URL='http://127.0.0.1:3002';
process.env.OLLAMA_URL='http://127.0.0.1:11434';
process.env.OLLAMA_MODEL=process.env.OLLAMA_MODEL||'qwen2.5-coder:7b';
process.env.INSPECTION_META_FILE=path.join(root,'data','inspection-links.json');

if(!process.env.DATABASE_URL||process.env.DATABASE_URL.includes('YOUR_')){
  console.error('Enter your Supabase DATABASE_URL in backend/.env, then run START.cmd again.');
  process.exit(1);
}

mkdirSync(path.join(root,'data'),{recursive:true});
const children=[];
function startService(name,exe,args,opts){
  const logOut=openSync(path.join(root,'data',`${name}.log`),'a');
  const logErr=openSync(path.join(root,'data',`${name}.error.log`),'a');
  const proc=spawn(exe,args,{windowsHide:true,stdio:['ignore',logOut,logErr],...opts});
  proc.on('error',()=>console.error(`Could not start ${name}. See data/${name}.error.log.`));
  proc.on('exit',code=>{if(code&&!shuttingDown)console.error(`${name} stopped (code ${code}). See data/${name}.error.log.`);});
  children.push(proc);
  return proc;
}

let shuttingDown=false;
function stopAll(){
  shuttingDown=true;
  for(const proc of children){
    try{
      if(proc.pid&&process.platform==='win32'){
        spawn('taskkill',['/PID',String(proc.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
      }else{
        proc.kill();
      }
    }catch{}
  }
}

const pyDir=path.join(root,'runtime','python');
const pyExe=path.join(pyDir,'python.exe');
const visionBaseEnv={
  ...process.env,
  PYTHONHOME:pyDir,
  PYTHONPATH:'',
  PYTHONDONTWRITEBYTECODE:'1',
  TORCH_HOME:path.join(root,'runtime','torch'),
  YOLO_CONFIG_DIR:path.join(root,'data','ultralytics'),
};

// 1. Unmodified OpenCV / AgriVision AI return inspection service (port 8000)
startService('inspection',pyExe,['-u','app.py','--host','127.0.0.1','--port','8000'],{
  cwd:path.join(root,'opencv'),
  env:visionBaseEnv,
});

// 2. Bundled offline Whisper speech service (port 3002)
const speechDir=path.join(root,'runtime','speech-site-packages');
const whisperCache=path.join(root,'runtime','whisper');
if(existsSync(path.join(root,'backend','speech','server.py'))&&existsSync(speechDir)){
  startService('speech',pyExe,['-u','speech/server.py'],{
    cwd:path.join(root,'backend'),
    env:{
      ...process.env,
      PYTHONHOME:pyDir,
      PYTHONPATH:speechDir,
      PYTHONDONTWRITEBYTECODE:'1',
      WHISPER_CACHE:whisperCache,
      HF_HUB_OFFLINE:'1',
      SPEECH_PORT:'3002',
    },
  });
}

// 3. Bundled portable Ollama service + qwen2.5-coder:7b (port 11434)
const ollamaExe=path.join(root,'runtime','ollama','ollama.exe');
const ollamaModels=path.join(root,'runtime','ollama-models');
if(existsSync(ollamaExe)&&existsSync(ollamaModels)){
  startService('ollama',ollamaExe,['serve'],{
    cwd:path.join(root,'runtime','ollama'),
    env:{
      ...process.env,
      OLLAMA_HOST:'127.0.0.1:11434',
      OLLAMA_MODELS:ollamaModels,
      OLLAMA_ORIGINS:'*',
    },
  });
}

const app=express();
const api=createApp();
app.use((req,res,next)=>req.path.startsWith('/api/')?api(req,res,next):next());
app.use('/operations',express.static(path.join(root,'operations')));
app.use('/operations',(_req,res)=>res.sendFile(path.join(root,'operations','index.html')));
app.use(express.static(path.join(root,'web')));
app.get('/whatsapp',(_req,res)=>res.sendFile(path.join(root,'web','index.html')));
app.get('/',(_req,res)=>res.sendFile(path.join(root,'web','index.html')));

const server=app.listen(port,'127.0.0.1',()=>{
  const url=`http://127.0.0.1:${port}`;
  console.log(`AgriRental is starting at: ${url}`);
  console.log('Bundled services:');
  console.log('  - Website & API:     http://127.0.0.1:'+port);
  console.log('  - OpenCV Inspection: http://127.0.0.1:8000 (may take ~1 min to load models)');
  console.log('  - Whisper Voice:     http://127.0.0.1:3002 (offline multilingual small model)');
  console.log('  - Ollama AI Chat:    http://127.0.0.1:11434 ('+process.env.OLLAMA_MODEL+')');
  console.log('\nKeep this window open. Close it (or press Ctrl+C) to stop all services.\n');
  if(!process.env.PORTABLE_NO_BROWSER){
    spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,stdio:'ignore'}).on('error',()=>{});
  }
});

server.on('error',error=>{
  console.error(`Cannot start website (${error.code}). Close another AgriRental window or change PORT in backend/.env.`);
  stopAll();
  process.exitCode=1;
});
for(const signal of ['SIGINT','SIGTERM']){
  process.on(signal,()=>{stopAll();server.close(()=>process.exit(0));});
}
process.on('exit',stopAll);
