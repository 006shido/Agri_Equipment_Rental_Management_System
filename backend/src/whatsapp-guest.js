import {createDatabasePool} from './database-pool.js';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {processConversation} from './whatsapp-conversation.js';
import {createWhatsappAI,normalizeDigits,normalizeSpokenPhone} from './whatsapp-ai.js';
import {mountWhatsappSpeech} from './whatsapp-speech.js';

const fail=(status,message)=>Object.assign(Error(message),{status});
const hash=token=>createHash('sha256').update(token).digest('hex');
export const guestWelcome='नमस्ते! Welcome to Dharti Agri Rentals. I can help you request farm equipment. What is your name?';

export async function guestConversation(saved,rows,message,saveRequest,now=new Date(),assistant){
 const assistance=assistant?await assistant(saved,rows,message.text,now):null;
 if(assistance?.reply)return{state:saved,reply:assistance.reply};
 const contact={...saved.contact};let text=normalizeDigits(assistance?.input||message.text.trim());
 if(/^(haan|han)$/i.test(text))text='yes';
 if(!contact.name){
  if(text.length<2||text.length>100)return{state:saved,reply:'Please enter your name (2–100 characters).'};
  contact.name=text.replace(/^(?:my name is|mera naam|मेरा नाम)\s+(.+?)(?:\s+(?:hai|है))?$/i,'$1');return{state:{...saved,contact},reply:`Thank you, ${contact.name}. What is your 10-digit mobile number? Our staff will use it to follow up on your request.`};
 }
 if(!contact.phone){
  const phone=normalizeSpokenPhone(text);
  if(!/^[6-9]\d{9}$/.test(phone))return{state:saved,reply:'Please enter a valid 10-digit Indian mobile number.'};
  contact.phone=phone;
  const result=await processConversation({}, {...rows,farmers:[{id:'guest',name:contact.name}]},{...message,key:'guest',channel:'simulator',farmerId:'guest',text:'hi'},()=>{throw Error('Unexpected request')},now);
  return{state:{...result.state,contact},reply:result.reply};
 }
 const result=await processConversation(saved,{...rows,farmers:[{id:'guest',name:contact.name}]},{...message,text,key:'guest',channel:'simulator',farmerId:'guest'},data=>saveRequest({...data,name:contact.name,phone:contact.phone,village:saved.session?.draft?.village}),now);
 return{state:{...result.state,contact},reply:result.reply,requestId:result.bookingId||null};
}

export function createGuestStore(env,request=fetch){
 const assistant=createWhatsappAI(env,request);
 const pool=createDatabasePool({connectionString:env.DATABASE_URL,max:3,connectionTimeoutMillis:10000,...(env.DATABASE_SSL_CA?{ssl:{ca:env.DATABASE_SSL_CA.replaceAll('\\n','\n'),rejectUnauthorized:true}}:{})});
 return{
  close:()=>pool.end(),
  async authorize(token){if(!(await pool.query('select 1 from public.agri_whatsapp_guest_sessions where token_hash=$1 and expires_at>now()',[hash(token)])).rowCount)throw fail(410,'This conversation has expired. Start a new chat.')},
  async open(){const token=randomBytes(32).toString('hex');await pool.query('insert into public.agri_whatsapp_guest_sessions(token_hash) values($1)',[hash(token)]);return{token,messages:[],welcome:guestWelcome}},
  async history(token){
   const key=hash(token);
   if(!(await pool.query('select 1 from public.agri_whatsapp_guest_sessions where token_hash=$1 and expires_at>now()',[key])).rowCount)throw fail(410,'This conversation has expired. Start a new chat.');
   const messages=(await pool.query('select message_id,message_text,reply_text,request_id,created_at from public.agri_whatsapp_guest_messages where token_hash=$1 order by created_at desc limit 100',[key])).rows.reverse();
   return{messages,welcome:guestWelcome};
  },
  async message(token,{id,text}){
   const key=hash(token);
   const initial=(await pool.query('select state from public.agri_whatsapp_guest_sessions where token_hash=$1 and expires_at>now()',[key])).rows[0];
   if(!initial)throw fail(410,'This conversation has expired. Start a new chat.');
   const [equipment,tariffs]=await Promise.all([
    pool.query('select id,type,status from public.agri_equipment order by id'),
    pool.query('select equipment_type,rate,billing_unit,effective_from from public.agri_tariffs')
   ]);
   // No client is checked out while Ollama generates its answer.
   const assistance=await assistant(initial.state,{equipment:equipment.rows,tariffs:tariffs.rows,bookings:[]},text);
   const client=await pool.connect();
   try{
    await client.query('begin');
    const session=(await client.query('select state from public.agri_whatsapp_guest_sessions where token_hash=$1 and expires_at>now() for update',[key])).rows[0];
    if(!session)throw fail(410,'This conversation has expired. Start a new chat.');
    const prior=(await client.query('select * from public.agri_whatsapp_guest_messages where token_hash=$1 and message_id=$2',[key,id])).rows[0];
    if(prior){if(prior.message_text!==text)throw fail(409,'This message ID is already in use.');await client.query('commit');return{reply:prior.reply_text,requestId:prior.request_id,duplicate:true}}
    if(assistance?.input&&JSON.stringify(initial.state)!==JSON.stringify(session.state))throw fail(409,'Your conversation changed while the assistant was answering. Please send that message again.');
    // Read only rental context. Never query or match app_users/farmers by phone.
    const rows={bookings:[]};
    rows.equipment=(await client.query('select id,type,status from public.agri_equipment order by id')).rows;
    rows.tariffs=(await client.query('select equipment_type,rate,billing_unit,effective_from from public.agri_tariffs')).rows;
    const result=await guestConversation(session.state,rows,{id,text},async data=>{
     const requestId='WA-'+randomUUID();
     await client.query('insert into public.agri_whatsapp_guest_requests(id,token_hash,contact_name,contact_phone,village,equipment_id,requested_start,requested_end,units) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[requestId,key,data.name,data.phone,data.village||'',data.equipmentId,data.start,data.end,data.units]);
     return requestId;
    },new Date(),async()=>assistance);
    await client.query('update public.agri_whatsapp_guest_sessions set state=$2::jsonb where token_hash=$1',[key,JSON.stringify(result.state)]);
    await client.query('insert into public.agri_whatsapp_guest_messages(token_hash,message_id,message_text,reply_text,request_id) values($1,$2,$3,$4,$5)',[key,id,text,result.reply,result.requestId||null]);
    await client.query('commit');return{reply:result.reply,requestId:result.requestId||null,duplicate:false};
   }catch(e){try{await client.query('rollback')}catch{}throw e}finally{client.release(client.agriConnectionFailed===true)}
  },
  async requests(){return(await pool.query('select id,contact_name,contact_phone,village,equipment_id,requested_start,requested_end,units,status,created_at from public.agri_whatsapp_guest_requests order by created_at desc limit 100')).rows}
 };
}

export function mountGuestWhatsapp(app,{env,limited,providedStore,request=fetch}){
 let store=providedStore;
 const db=()=>{if(!store){if(!env.DATABASE_URL)throw fail(503,'Chat is temporarily unavailable. Please try again later.');store=createGuestStore(env,request)}return store};
 const token=req=>{const value=req.headers['x-whatsapp-session'];if(typeof value!=='string'||! /^[a-f0-9]{64}$/.test(value))throw fail(410,'Start a new chat to continue.');return value};
 mountWhatsappSpeech(app,{env,limited,request,authorize:req=>db().authorize(token(req))});
 const wrap=fn=>async(req,res)=>{res.set('Cache-Control','no-store');try{await fn(req,res)}catch(e){if(e.code==='42P01')throw fail(503,'Chat setup is not ready. Please contact the business.');if(e.message==='Connection terminated due to connection timeout')throw fail(503,'Chat service is temporarily unavailable because its database connection timed out.');throw e}};
 app.post('/api/public/whatsapp/session',limited(10),wrap(async(req,res)=>res.status(201).json(await db().open())));
 app.get('/api/public/whatsapp/messages',limited(40),wrap(async(req,res)=>res.json(await db().history(token(req)))));
 app.post('/api/public/whatsapp/messages',limited(25),wrap(async(req,res)=>{
  const key=token(req),{id,text}=req.body||{};
  if(typeof id!=='string'||! /^[\w-]{1,100}$/.test(id)||typeof text!=='string'||!text.trim()||text.length>500)throw fail(400,'Enter a message of 1–500 characters.');
  res.json(await db().message(key,{id,text:text.trim()}));
 }));
 return db;
}
