import {readFile} from 'node:fs/promises';
import pg from 'pg';

if(!process.env.DATABASE_URL)throw Error('Configure DATABASE_URL in backend/.env first.');
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,...(process.env.DATABASE_SSL_CA?{ssl:{ca:process.env.DATABASE_SSL_CA.replaceAll('\\n','\n'),rejectUnauthorized:true}}:{})});
try{
 for(const file of ['005_whatsapp_integration.sql','006_whatsapp_guest_chat.sql','007_whatsapp_booking_link.sql']){
  const sql=await readFile(new URL('../supabase/'+file,import.meta.url),'utf8');
  await pool.query(sql);
 }
 console.log('WhatsApp conversation tables and indexes are ready. Existing records were preserved.');
}catch(e){console.error('WhatsApp setup failed ('+(e.code||'configuration')+'). Check the database connection and custom-auth schema.');process.exitCode=1}finally{await pool.end()}
