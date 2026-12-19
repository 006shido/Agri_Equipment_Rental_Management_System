// Exercises the real shared booking action inside a transaction rolled back below.
import pg from 'pg';
import {processConversation} from '../src/whatsapp-conversation.js';
import {indiaDate} from '../../whatsapp-integration/local-demo/request.mjs';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,...(process.env.DATABASE_SSL_CA?{ssl:{ca:process.env.DATABASE_SSL_CA.replaceAll('\\n','\n'),rejectUnauthorized:true}}:{})});
const client=await pool.connect();
try{
 await client.query('begin');
 const actor=(await client.query("select id from public.app_users where is_active and role='staff' and is_test_account=true limit 1")).rows[0];
 if(!actor)throw Error('Dedicated test staff account is required.');
 await client.query('set local role agri_runtime');
 await client.query("select set_config('app.user_id',$1,true)",[actor.id]);
 const rows={};for(const table of ['farmers','equipment','tariffs','bookings'])rows[table]=(await client.query('select * from public.agri_'+table)).rows;
 const farmer=rows.farmers.find(f=>f.id==='TEST-FARMER')||rows.farmers[0];
 if(!farmer)throw Error('No farmer record available.');
 const future=new Date();future.setDate(future.getDate()+30);const date=indiaDate(future);
 let state={},savedId;
 for(const [i,text] of ['hi','1','Rau','2',date,'YES'].entries()){
  const result=await processConversation(state,rows,{key:'rollback-check',id:'check-'+i,channel:'simulator',farmerId:farmer.id,text},async data=>{
   await client.query("select public.agri_apply_action('request',$1::jsonb)",[JSON.stringify(data)]);
   const record=(await client.query('select id,status from public.agri_bookings where created_at=transaction_timestamp() and created_by=$1 and farmer_id=$2',[actor.id,farmer.id])).rows[0];
   if(record?.status!=='New')throw Error('Shared action did not create a New request.');
   return record.id;
  });
  state=result.state;if(result.bookingId)savedId=result.bookingId;
 }
 if(!savedId)throw Error('Conversation did not create a request. Check seed drill availability and tariffs.');
 console.log('PASS: guided conversation created a New booking using agri_apply_action.');
}finally{
 await client.query('rollback');client.release();await pool.end();
 console.log('Verification transaction rolled back; no test booking was retained.');
}
