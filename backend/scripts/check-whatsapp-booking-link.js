// Verify conversion/retry against Supabase, then roll back every change.
import pg from 'pg';
import assert from 'node:assert/strict';
import {convertGuestRequest} from '../src/whatsapp-bookings.js';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,...(process.env.DATABASE_SSL_CA?{ssl:{ca:process.env.DATABASE_SSL_CA.replaceAll('\\n','\n'),rejectUnauthorized:true}}:{})});
const client=await pool.connect();
try{
 await client.query('begin');
 const actor=(await client.query("select id from public.app_users where role='staff' and is_active and is_test_account=true limit 1")).rows[0];
 const farmer=(await client.query("select id from public.agri_farmers order by (id='TEST-FARMER') desc,id limit 1")).rows[0];
 const request=(await client.query('select id from public.agri_whatsapp_guest_requests where booking_id is null order by created_at desc limit 1')).rows[0];
 if(!actor||!farmer||!request)throw Error('Need a dedicated staff test account, a farmer and a pending WhatsApp request.');
 const txPool={async connect(){return{release(){},query(sql,args){if(sql==='begin')return client.query('savepoint whatsapp_check');if(sql==='commit')return client.query('release savepoint whatsapp_check');if(sql==='rollback')return client.query('rollback to savepoint whatsapp_check');return client.query(sql,args)}}}};
 const first=await convertGuestRequest(txPool,actor.id,request.id,farmer.id);
 const second=await convertGuestRequest(txPool,actor.id,request.id,farmer.id);
 assert.equal(first,second);
 const booking=(await client.query('select status,farmer_id from public.agri_bookings where id=$1',[first])).rows[0];
 assert.equal(booking.status,'New');assert.equal(booking.farmer_id,farmer.id);
 const linked=(await client.query('select status,booking_id from public.agri_whatsapp_guest_requests where id=$1',[request.id])).rows[0];
 assert.equal(linked.status,'Reviewed');assert.equal(linked.booking_id,first);
 console.log('PASS: saved WhatsApp request converts to one linked New booking; retries return the same booking.');
}finally{await client.query('rollback');client.release();await pool.end();console.log('All verification changes rolled back. Original WhatsApp request preserved.');}
