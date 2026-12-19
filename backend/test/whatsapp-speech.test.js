import express from 'express';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountWhatsappSpeech} from '../src/whatsapp-speech.js';
async function start(t,request,authorize=async()=>{}){
 const app=express();mountWhatsappSpeech(app,{env:{},request,authorize,limited:()=>((req,res,next)=>next())});
 app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());return'http://127.0.0.1:'+server.address().port+'/api/public/whatsapp';
}
test('speech proxy forwards audio to the local service and returns editable text',async t=>{
 let authorized=false;
 const base=await start(t,async(url,options)=>{assert.equal(url,'http://127.0.0.1:3002/transcribe?language=hinglish');assert.equal(Buffer.from(options.body).toString(),'test-recording');return Response.json({text:'मुझे tractor चाहिए',language:'hi'})},async()=>authorized=true);
 const r=await fetch(base+'/transcribe?language=hinglish',{method:'POST',headers:{'Content-Type':'audio/webm'},body:'test-recording'});assert.equal(r.status,200);assert.equal((await r.json()).text,'मुझे tractor चाहिए');assert.equal(authorized,true);
});
test('speech requests require a guest conversation before invoking the model',async t=>{
 const base=await start(t,()=>{throw Error('must not call service')},async()=>{throw Object.assign(Error('Conversation expired'),{status:410})});
 const r=await fetch(base+'/transcribe',{method:'POST',headers:{'Content-Type':'audio/webm'},body:'data'});assert.equal(r.status,410);
});
test('speech proxy rejects invalid languages and explains an offline local service',async t=>{
 const base=await start(t,async()=>{throw Error('offline')});
 let r=await fetch(base+'/transcribe?language=unsupported',{method:'POST',headers:{'Content-Type':'audio/webm'},body:'data'});assert.equal(r.status,400);
 r=await fetch(base+'/transcribe?language=hi',{method:'POST',headers:{'Content-Type':'audio/webm'},body:'data'});assert.equal(r.status,503);assert.match((await r.json()).error,/Local speech/);
});
