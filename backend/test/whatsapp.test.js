import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createCustomApp} from '../src/custom-app.js';
import {matchFarmer,processConversation} from '../src/whatsapp-conversation.js';

const now=new Date('2026-12-19T05:00:00Z');
const rows={farmers:[{id:'F1',name:'Farmer',phone:'9876543210'}],equipment:[{id:'REAL-SD1',type:'Seed Drill',status:'Available'}],tariffs:[{equipment_type:'Seed Drill',rate:1234,billing_unit:'acre',effective_from:'2020-01-01'}],bookings:[]};
test('guided conversation uses the shared fleet and tariff and creates only a request after YES',async()=>{
 let state={},saved;
 for(const [i,text] of ['hi','1','Rau','3','25 12 2026','YES'].entries()){
  const result=await processConversation(state,structuredClone(rows),{id:'m'+i,key:'s1',channel:'simulator',farmerId:'F1',text},async data=>{saved=data;return'AF-REAL'},now);
  state=result.state;
  if(i<5)assert.equal(saved,undefined);
  if(i===4)assert.match(result.reply,/3702/);
  if(i===5){assert.equal(result.bookingId,'AF-REAL');assert.match(result.reply,/AF-REAL/);assert.doesNotMatch(result.reply,/की पुष्टि हो गई/)}
 }
 assert.equal(saved.equipmentId,'REAL-SD1');assert.equal(saved.farmerId,'F1');assert.equal(saved.units,3);
 assert.equal(saved.start,'2026-12-25T03:30:00.000Z');
});
test('confirmation rechecks shared reservations and never saves unavailable equipment',async()=>{
 const data=structuredClone(rows);data.bookings=[{equipment_id:'REAL-SD1',status:'Confirmed',requested_start:'2026-12-25T00:00:00Z',requested_end:'2026-12-25T12:00:00Z'}];
 const result=await processConversation({session:{step:'confirm',draft:{type:'seed drill',village:'Rau',quantity:3,date:'2026-12-25'}}},data,{id:'m',key:'s',channel:'simulator',farmerId:'F1',text:'YES'},()=>{throw Error('must not save')},now);
 assert.equal(result.bookingId,null);assert.equal(result.state.session.step,'date');
});
test('ambiguous and unknown phone numbers cannot submit farmer requests',async()=>{
 assert.equal(matchFarmer(rows.farmers,'919876543210').id,'F1');
 assert.equal(matchFarmer([...rows.farmers,{id:'F2',phone:'+91 98765 43210'}],'919876543210'),null);
 const result=await processConversation({},rows,{id:'m',key:'w',channel:'whatsapp',sender:'919999999999',text:'YES'},()=>{throw Error('must not save')},now);
 assert.equal(result.bookingId,undefined);assert.equal(result.farmerId,undefined);
});
async function start(t,role='staff',env={},store={},request=fetch){
 const repo={session:async()=>({id:'U1',role})};
 const server=createCustomApp(env,request,repo,store).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 return'http://127.0.0.1:'+server.address().port+'/api/integrations/whatsapp';
}
const headers={'Content-Type':'application/json',Authorization:'Bearer '+'a'.repeat(64)};
test('WhatsApp staff routes reject customers and anonymous visitors',async t=>{
 const base=await start(t,'customer');
 assert.equal((await fetch(base+'/state')).status,401);
 assert.equal((await fetch(base+'/state',{headers})).status,403);
 assert.equal((await fetch(base+'/simulate',{method:'POST',headers,body:JSON.stringify({id:'x',farmerId:'F1',text:'YES'})})).status,403);
});
test('simulator uses authenticated staff identity and shared persistent processor',async t=>{
 let message;
 const base=await start(t,'staff',{}, {process:async(actor,input)=>{assert.equal(actor,'U1');message=input;return{reply:'saved',bookingId:'AF-1'}}});
 const r=await fetch(base+'/simulate',{method:'POST',headers,body:JSON.stringify({id:'m',farmerId:'F1',text:'hi',actor:'admin'})});
 assert.equal(r.status,200);assert.equal(message.key,'sim:U1:F1');assert.equal(message.channel,'simulator');
});
test('Meta webhook validates raw signature, phone ID and sends the saved reply',async t=>{
 const env={WA_TOKEN:'server-token',WA_PHONE_NUMBER_ID:'phone1',WA_APP_SECRET:'app-secret',WA_VERIFY_TOKEN:'verify-token',WA_GRAPH_VERSION:'v-test',WHATSAPP_ACTOR_USER_ID:'U1'};
 let processed=0,sent=0,marked;
 const store={process:async()=>{processed++;return{reply:'Shared booking reply',duplicate:false}},markReply:async(id,status)=>marked={id,status}};
 const base=await start(t,'staff',env,store,async(url,options)=>{sent++;assert.equal(JSON.parse(options.body).text.body,'Shared booking reply');return Response.json({})});
 let r=await fetch(base+'/webhook?hub.mode=subscribe&hub.verify_token=verify-token&hub.challenge=123');assert.equal(await r.text(),'123');
 const payload=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'phone1'},messages:[{id:'wamid1',from:'919876543210',type:'text',text:{body:'hi'}}]}}]}]});
 r=await fetch(base+'/webhook',{method:'POST',headers:{'Content-Type':'application/json'},body:payload});assert.equal(r.status,403);assert.equal(processed,0);
 const signature='sha256='+createHmac('sha256',env.WA_APP_SECRET).update(payload).digest('hex');
 r=await fetch(base+'/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-hub-signature-256':signature},body:payload});assert.equal(r.status,200);assert.equal(processed,1);assert.equal(sent,1);assert.deepEqual(marked,{id:'wamid1',status:'sent'});
});
test('a duplicate delivered webhook never resends its reply',async t=>{
 const env={WA_TOKEN:'token',WA_PHONE_NUMBER_ID:'p',WA_APP_SECRET:'secret',WA_VERIFY_TOKEN:'verify',WA_GRAPH_VERSION:'v-test',WHATSAPP_ACTOR_USER_ID:'U1'};
 const base=await start(t,'staff',env,{process:async()=>({reply:'saved',duplicate:true,replyStatus:'sent'})},()=>{throw Error('must not send twice')});
 const body=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'p'},messages:[{id:'id',from:'919876543210',type:'text',text:{body:'YES'}}]}}]}]});
 const r=await fetch(base+'/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-hub-signature-256':'sha256='+createHmac('sha256','secret').update(body).digest('hex')},body});assert.equal(r.status,200);
});
