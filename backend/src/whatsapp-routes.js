import express from 'express';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {createWhatsappStore} from './whatsapp-store.js';
import {processConversation} from './whatsapp-conversation.js';
import {mountGuestWhatsapp} from './whatsapp-guest.js';

const fail=(status,message)=>Object.assign(Error(message),{status});
export function mountWhatsapp(app,{env,auth,limited,request=fetch,providedStore}){
 const guests=mountGuestWhatsapp(app,{env,limited,providedStore:providedStore?.guest,request});
 let store=providedStore;
 const db=()=>{
  if(!store){if(!env.DATABASE_URL)throw fail(503,'WhatsApp storage is not configured.');store=createWhatsappStore(env)}
  return store;
 };
 const staff=(req,res,next)=>['staff','admin'].includes(req.identity.role)?next():next(fail(403,'WhatsApp workspace is available to staff and administrators.'));
 const config=()=>({configured:!!(env.WA_TOKEN&&env.WA_PHONE_NUMBER_ID&&env.WA_APP_SECRET&&env.WA_VERIFY_TOKEN&&env.WA_GRAPH_VERSION&&env.WHATSAPP_ACTOR_USER_ID),webhookPath:'/api/integrations/whatsapp/webhook'});
 async function process(actor,message){
  if(typeof message.id!=='string'||!message.id||message.id.length>200||typeof message.text!=='string'||!message.text.trim()||message.text.length>500)throw fail(400,'Provide a message ID and 1–500 characters of text.');
  try{return await db().process(actor,message,(saved,rows,create)=>processConversation(saved,rows,message,create))}catch(e){if(e.code==='42P01')throw fail(503,'WhatsApp setup is incomplete. Run backend/supabase/005_whatsapp_integration.sql.');throw e}
 }
 app.get('/api/integrations/whatsapp/state',auth,staff,async(req,res)=>{
  try{res.json({...config(),messages:await db().history(),guestRequests:await guests().requests()})}catch(e){if(e.code==='42P01')throw fail(503,'WhatsApp setup is incomplete. Run npm run setup:whatsapp in backend.');throw e}
 });
 app.post('/api/integrations/whatsapp/simulate',limited(30),auth,staff,async(req,res)=>{
  const{id,text,farmerId}=req.body||{};
  if(typeof farmerId!=='string'||!farmerId||farmerId.length>200)throw fail(400,'Select a farmer.');
  const result=await process(req.identity.id,{id,text,farmerId,key:'sim:'+req.identity.id+':'+farmerId,channel:'simulator'});
  res.json(result);
 });
 // An optional Edge Function can forward verified text here using the existing
 // backend integration secret. The browser never receives this secret.
 app.post('/api/integrations/whatsapp/message',limited(60),async(req,res)=>{
  const expected=env.WHATSAPP_INTEGRATION_TOKEN||'';
  const supplied=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]||'';
  if(expected.length<32||Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))throw fail(401,'WhatsApp integration authentication failed.');
  if(!env.WHATSAPP_ACTOR_USER_ID)throw fail(503,'Configure the WhatsApp staff actor.');
  const{id,text,from}=req.body||{};
  if(typeof from!=='string'||!/^\d{10,15}$/.test(from))throw fail(400,'Invalid WhatsApp sender.');
  res.json(await process(env.WHATSAPP_ACTOR_USER_ID,{id,text,sender:from,key:'wa:'+from,channel:'whatsapp'}));
 });
 app.get('/api/integrations/whatsapp/webhook',(req,res)=>{
  if(env.WA_VERIFY_TOKEN&&req.query['hub.mode']==='subscribe'&&req.query['hub.verify_token']===env.WA_VERIFY_TOKEN)return res.type('text').send(String(req.query['hub.challenge']||''));
  res.status(403).json({error:'Webhook verification failed.'});
 });
 app.post('/api/integrations/whatsapp/webhook',limited(60),async(req,res)=>{
  if(!config().configured)throw fail(503,'WhatsApp credentials are not configured.');
  const signature=req.headers['x-hub-signature-256'];
  const expected='sha256='+createHmac('sha256',env.WA_APP_SECRET).update(req.body).digest('hex');
  if(typeof signature!=='string'||signature.length!==expected.length||!timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))throw fail(403,'Invalid webhook signature.');
  let body;try{body=JSON.parse(req.body.toString('utf8'))}catch{throw fail(400,'Invalid webhook JSON.')}
  if(body.object!=='whatsapp_business_account')return res.json({received:true});
  for(const entry of body.entry||[])for(const change of entry.changes||[]){
   const value=change.value;
   if(change.field!=='messages'||value?.metadata?.phone_number_id!==env.WA_PHONE_NUMBER_ID)continue;
   for(const message of value.messages||[]){
    if(message.type!=='text')continue;
    if(typeof message.from!=='string'||!/^\d{10,15}$/.test(message.from))continue;
    const result=await process(env.WHATSAPP_ACTOR_USER_ID,{id:message.id,text:message.text?.body,sender:message.from,key:'wa:'+message.from,channel:'whatsapp'});
    if(result.duplicate&&result.replyStatus==='sent')continue;
    let sent=false;
    try{
     const response=await request(`https://graph.facebook.com/${encodeURIComponent(env.WA_GRAPH_VERSION)}/${encodeURIComponent(env.WA_PHONE_NUMBER_ID)}/messages`,{method:'POST',headers:{Authorization:'Bearer '+env.WA_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:message.from,type:'text',text:{body:result.reply}}),signal:AbortSignal.timeout(10000)});
     sent=response.ok;
    }finally{await db().markReply(message.id,sent?'sent':'failed')}
    if(!sent)throw fail(502,'WhatsApp reply delivery failed; the saved request will not be duplicated on retry.');
   }
  }
  res.json({received:true});
 });
}
