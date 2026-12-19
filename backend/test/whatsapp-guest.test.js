import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guestConversation,guestWelcome} from '../src/whatsapp-guest.js';
import {createCustomApp} from '../src/custom-app.js';
const rows={equipment:[{id:'SD1',type:'Seed Drill',status:'Available'}],tariffs:[{equipment_type:'Seed Drill',rate:900,billing_unit:'acre',effective_from:'2020-01-01'}],bookings:[]};
test('guest chat collects contact details and saves an unverified inquiry without a farmer identity',async()=>{
 let state={},saved;
 const now=new Date('2026-12-19T00:00:00Z');
 for(const [i,text] of ['Test visitor','9876543210','1','Rau','3','25 12 2026','YES'].entries()){
  const result=await guestConversation(state,rows,{id:'m'+i,text},async data=>{saved=data;return'WA-inquiry'},now);
  state=result.state;
  if(i<6)assert.equal(saved,undefined);
  if(i===6){assert.equal(result.requestId,'WA-inquiry');assert.match(result.reply,/WA-inquiry/)}
 }
 assert.equal(saved.name,'Test visitor');assert.equal(saved.phone,'9876543210');assert.equal(saved.village,'Rau');assert.equal(saved.equipmentId,'SD1');assert.equal(saved.units,3);assert.equal(saved.farmerId,'guest');
});
test('invalid guest phone does not advance or search existing accounts',async()=>{
 const saved={contact:{name:'Visitor'}};
 const result=await guestConversation(saved,rows,{id:'m',text:'123'},()=>{throw Error('must not save')});
 assert.equal(result.state,saved);assert.match(result.reply,/valid 10-digit/);
});
async function start(t,guest){
 const server=createCustomApp({},fetch,{session:async()=>{throw Error('Public chat must not authenticate an app account')}},{guest}).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));t.after(()=>server.close());return'http://127.0.0.1:'+server.address().port+'/api/public/whatsapp';
}
test('public customer chat opens and sends without account login',async t=>{
 const token='a'.repeat(64);let sent;
 const base=await start(t,{open:async()=>({token,welcome:guestWelcome,messages:[]}),history:async key=>{assert.equal(key,token);return{messages:[]}},message:async(key,message)=>{sent={key,message};return{reply:'What is your phone?'}}});
 let r=await fetch(base+'/session',{method:'POST'});assert.equal(r.status,201);assert.equal((await r.json()).token,token);
 r=await fetch(base+'/messages',{headers:{'X-WhatsApp-Session':token}});assert.equal(r.status,200);
 r=await fetch(base+'/messages',{method:'POST',headers:{'Content-Type':'application/json','X-WhatsApp-Session':token},body:JSON.stringify({id:'m1',text:'Visitor',farmerId:'other-user',role:'admin'})});assert.equal(r.status,200);assert.deepEqual(sent,{key:token,message:{id:'m1',text:'Visitor'}});
});
test('public chat requires its own opaque conversation token and never lists all conversations',async t=>{
 const base=await start(t,{history:async()=>{throw Error('must not read without a token')}});
 const r=await fetch(base+'/messages');assert.equal(r.status,410);
 const unknown=await fetch(base+'/messages',{headers:{Authorization:'Bearer '+'b'.repeat(64)}});assert.equal(unknown.status,410);
});
