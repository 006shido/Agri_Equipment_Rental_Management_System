import test from 'node:test';import assert from 'node:assert/strict';import {createCustomApp} from '../src/custom-app.js';
test('payment proof requires a customer, valid image bytes and persists as unverified',async t=>{
 let role='customer',saved;
 const app=createCustomApp({},fetch,{session:async()=>({id:'customer',role}),submitProof:async(id,data)=>saved={id,...data}});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());const url='http://127.0.0.1:'+server.address().port+'/api/payment-proofs';
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+'a'.repeat(64)};
 const data={bookingId:'booking',reference:'UTR123456',mime:'image/png',proof:Buffer.from([137,80,78,71,13,10,26,10]).toString('base64')};
 assert.equal((await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).status,401);
 role='staff';assert.equal((await fetch(url,{method:'POST',headers,body:JSON.stringify(data)})).status,403);role='customer';
 assert.equal((await fetch(url,{method:'POST',headers,body:JSON.stringify({...data,proof:Buffer.from('not an image').toString('base64')})})).status,400);
 const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(data)});assert.equal(response.status,201);assert.equal((await response.json()).status,'Awaiting verification');assert.equal(saved.id,'customer');assert.equal(saved.bookingId,'booking');assert.ok(Buffer.isBuffer(saved.bytes));
});
