import express from 'express';
const fail=(status,message)=>Object.assign(Error(message),{status});
export function mountWhatsappSpeech(app,{env,limited,authorize,request=fetch}){
 const base=(env.SPEECH_URL||'http://127.0.0.1:3002').replace(/\/$/,'');
 app.post('/api/public/whatsapp/transcribe',limited(8),express.raw({type:['audio/*','application/octet-stream'],limit:'6mb'}),async(req,res)=>{
  res.set('Cache-Control','no-store');
  await authorize(req);
  if(!Buffer.isBuffer(req.body)||!req.body.length)throw fail(400,'Record an audio message first.');
  const language=req.query.language||'auto';
  if(!['auto','en','hi','hinglish'].includes(language))throw fail(400,'Choose English, Hindi or Hinglish.');
  let response;
  try{response=await request(base+'/transcribe?language='+language,{method:'POST',headers:{'Content-Type':req.headers['content-type']||'application/octet-stream'},body:req.body,signal:AbortSignal.timeout(120000)})}
  catch{throw fail(503,'Local speech transcription is unavailable. Start the speech service on this laptop and retry.')}
  let data;try{data=await response.json()}catch{throw fail(502,'Speech transcription returned an invalid response.')}
  if(!response.ok)throw fail(response.status,data.error||'Unable to transcribe the recording.');
  if(typeof data.text!=='string'||!data.text.trim())throw fail(422,'No clear speech detected. Please try again.');
  res.json({text:data.text.trim().slice(0,500),language:data.language||language});
 });
 app.get('/api/public/whatsapp/capabilities',limited(30),async(req,res)=>{
  let speechReady=false;
  try{const r=await request(base+'/health',{signal:AbortSignal.timeout(1500)});speechReady=r.ok&&(await r.json()).ready===true}catch{}
  res.set('Cache-Control','no-store').json({assistantModel:env.OLLAMA_MODEL||'qwen2.5-coder:7b',speechReady,languages:['English','Hindi','Hinglish']});
 });
}
