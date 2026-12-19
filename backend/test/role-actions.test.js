import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCustomApp} from '../src/custom-app.js';
import {mapWorkspace,collections} from '../src/workspace.js';

test('all three roles enforce action permissions before database mutations',async t=>{
 for(const [role,action,allowed] of [['customer','payment',false],['customer','booking-status',false],['staff','booking-status',true],['admin','booking-status',true],['staff','approve-job',false],['staff','equipment',false],['staff','settings',false],['admin','approve-job',true],['staff','fuel',true],['customer','read-notifications',true],['admin','unknown-action',false]]){
  let writes=0;const rows=Object.fromEntries(collections.map(c=>[c,[]]));
  const repo={session:async()=>({id:'U1',role}),run:async(id,fn)=>fn({action:async()=>writes++,snapshot:async()=>rows})};
  const server=createCustomApp({},fetch,repo).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  try{const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/actions',{method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({action,data:{role:'admin'}})});assert.equal(response.status,allowed?200:403,role+': '+action);assert.equal(writes,allowed?1:0)}finally{server.close()}
 }
});

test('workspace preserves unassigned resources and excludes future tariffs',()=>{
 const rows=Object.fromEntries(collections.map(c=>[c,[]]));rows.equipment=[{id:'E1',type:'Tractor'}];rows.operators=[{id:'OP1'}];rows.bookings=[{id:'B1',equipment_type:'Tractor',equipment_id:null,operator_id:null}];rows.tariffs=[{equipment_type:'Tractor',rate:1000,billing_unit:'hour',effective_from:'2020-01-01',deposit:0},{equipment_type:'Tractor',rate:9000,billing_unit:'hour',effective_from:'2999-01-01'}];
 const result=mapWorkspace(rows);assert.equal(result.bookings[0].equipmentId,null);assert.equal(result.bookings[0].operatorId,null);assert.equal(result.tariffs.Tractor,1000);assert.equal(result.tariffDetails.Tractor.unit,'hour');
});

test('invalid request times and units never reach the database mutation',async t=>{
 let writes=0;const server=createCustomApp({},fetch,{session:async()=>({id:'U1',role:'customer'}),run:async()=>writes++}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 for(const data of [{equipmentId:'E1',start:'2027-01-02',end:'2027-01-01',units:1},{equipmentId:'E1',start:'2027-01-01',end:'2027-01-02',units:-2},{equipmentId:'E1',start:'invalid',end:'2027-01-02',units:1}]){
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/actions',{method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({action:'request',data})});assert.equal(response.status,400);
 }
 assert.equal(writes,0);
});

test('WhatsApp booking integration is token protected and calls the request action',async t=>{
 let saved;const rows=Object.fromEntries(collections.map(c=>[c,[]]));
 const repo={run:async(user,fn)=>{assert.equal(user,'staff-user');return fn({action:async(action,payload)=>{saved={action,payload}},snapshot:async()=>rows})}};
 const server=createCustomApp({WHATSAPP_INTEGRATION_TOKEN:'a'.repeat(32),WHATSAPP_ACTOR_USER_ID:'staff-user'},fetch,repo).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port+'/api/integrations/whatsapp/booking';
 let response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+'b'.repeat(32),'Content-Type':'application/json'},body:JSON.stringify({farmerId:'F1',equipmentId:'E1',start:'2027-01-01T09:00:00+05:30',end:'2027-01-01T11:00:00+05:30',units:2})});assert.equal(response.status,401);
 response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(32),'Content-Type':'application/json'},body:JSON.stringify({farmerId:'F1',equipmentId:'E1',start:'2027-01-01T09:00:00+05:30',end:'2027-01-01T11:00:00+05:30',units:2})});assert.equal(response.status,201);assert.equal(saved.action,'request');assert.equal(saved.payload.farmerId,'F1');assert.equal(saved.payload.units,2);
});
