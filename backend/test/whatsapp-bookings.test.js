import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCustomApp} from '../src/custom-app.js';
import {collections} from '../src/workspace.js';
import {withGuestRequests,convertGuestRequest} from '../src/whatsapp-bookings.js';
const request={id:'WA-1',contact_name:'Visitor',contact_phone:'9876543210',village:'Rau',equipment_id:'E1',requested_start:'2027-01-01T03:30Z',requested_end:'2027-01-01T11:30Z',units:'3',status:'Needs review',created_at:'2026-12-19T12:00Z',booking_id:null};
test('workspace maps pending requests and labels converted bookings without duplicating them',()=>{
 const result=withGuestRequests({bookings:[{id:'AF-1'}]},[request,{...request,id:'WA-2',booking_id:'AF-1',status:'Reviewed'}]);
 assert.equal(result.guestRequests[0].contactName,'Visitor');assert.equal(result.guestRequests[0].units,3);assert.equal(result.bookings.length,1);assert.equal(result.bookings[0].source,'WhatsApp');assert.equal(result.bookings[0].guestRequestId,'WA-2');
});
async function serve(t,role){
 let converted=0,reads=0;
 const rows=Object.fromEntries(collections.map(c=>[c,[]]));
 const repo={session:async()=>({id:'U1',role}),run:async(id,fn)=>fn({snapshot:async()=>rows}),guestRequests:async()=>{reads++;return[request]},convertGuestRequest:async(id,requestId,farmerId)=>{assert.equal(id,'U1');assert.equal(requestId,'WA-1');assert.equal(farmerId,'F1');converted++;return'AF-1'}};
 const server=createCustomApp({},fetch,repo).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());
 return{base:'http://127.0.0.1:'+server.address().port+'/api',counts:()=>({converted,reads})};
}
const headers={Authorization:'Bearer '+'a'.repeat(64),'Content-Type':'application/json'};

test('new farmer and booking use WhatsApp contact and rental details in one transaction',async()=>{
 let created=false,farmerPayload,bookingPayload;
 const client={release(){},async query(sql,args){
  if(sql.startsWith('select id from public.app_users'))return{rows:[{id:'U1'}]};
  if(sql.startsWith('select * from public.agri_whatsapp_guest_requests'))return{rows:[request]};
  if(sql.startsWith('select id from public.agri_farmers where phone'))return{rows:created?[{id:'NEW-FARMER'}]:[]};
  if(sql.includes("agri_apply_action('farmer'")){farmerPayload=JSON.parse(args[0]);created=true}
  if(sql.startsWith('select id from public.agri_farmers where id'))return{rows:[{id:'NEW-FARMER'}],rowCount:1};
  if(sql.includes("agri_apply_action('request'"))bookingPayload=JSON.parse(args[0]);
  if(sql.startsWith('select id from public.agri_bookings'))return{rows:[{id:'NEW-BOOKING'}]};
  return{rows:[]};
 }};
 assert.equal(await convertGuestRequest({connect:async()=>client},'U1','WA-1','from-whatsapp'),'NEW-BOOKING');
 assert.equal(farmerPayload.name,request.contact_name);assert.equal(farmerPayload.phone,request.contact_phone);assert.equal(farmerPayload.village,request.village);assert.equal(bookingPayload.farmerId,'NEW-FARMER');assert.equal(bookingPayload.equipmentId,request.equipment_id);assert.equal(bookingPayload.start,request.requested_start);assert.equal(bookingPayload.units,3);
});
test('admin Bookings workspace receives already saved guest requests',async t=>{
 const{base}=await serve(t,'admin');const response=await fetch(base+'/workspace',{headers});assert.equal(response.status,200);const data=await response.json();assert.equal(data.guestRequests[0].id,'WA-1');assert.equal(data.guestRequests[0].contactPhone,'9876543210');
});
test('customers neither receive guest contact data nor convert other visitors requests',async t=>{
 const{base,counts}=await serve(t,'customer');const data=await(await fetch(base+'/workspace',{headers})).json();assert.deepEqual(data.guestRequests,[]);assert.equal(counts().reads,0);
 const r=await fetch(base+'/integrations/whatsapp/requests/WA-1/booking',{method:'POST',headers,body:JSON.stringify({farmerId:'F1'})});assert.equal(r.status,403);assert.equal(counts().converted,0);
});
test('staff review explicitly selects a farmer and returns the refreshed workspace',async t=>{
 const{base,counts}=await serve(t,'staff');let r=await fetch(base+'/integrations/whatsapp/requests/WA-1/booking',{method:'POST',headers,body:'{}'});assert.equal(r.status,400);
 r=await fetch(base+'/integrations/whatsapp/requests/WA-1/booking',{method:'POST',headers,body:JSON.stringify({farmerId:'F1'})});assert.equal(r.status,200);assert.equal((await r.json()).role,'staff');assert.equal(counts().converted,1);
});
test('converting the same guest request twice creates only one booking',async()=>{
 let bookingId=null,writes=0;
 const client={release(){},async query(sql,args){
  if(sql.startsWith('select id from public.app_users'))return{rows:[{id:'U1'}]};
  if(sql.startsWith('select * from public.agri_whatsapp_guest_requests'))return{rows:[{...request,booking_id:bookingId}]};
  if(sql.startsWith('select id from public.agri_farmers'))return{rows:[{id:'F1'}],rowCount:1};
  if(sql.includes("agri_apply_action('request'")){writes++;assert.equal(JSON.parse(args[0]).farmerId,'F1');return{rows:[]}}
  if(sql.startsWith('select id from public.agri_bookings'))return{rows:[{id:'AF-1'}]};
  if(sql.startsWith('update public.agri_whatsapp_guest_requests'))bookingId=args[1];
  return{rows:[]};
 }};
 const pool={connect:async()=>client};assert.equal(await convertGuestRequest(pool,'U1','WA-1','F1'),'AF-1');assert.equal(await convertGuestRequest(pool,'U1','WA-1','F1'),'AF-1');assert.equal(writes,1);
});
