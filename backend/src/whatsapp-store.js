import {createDatabasePool} from './database-pool.js';

export function createWhatsappStore(env) {
 const pool=createDatabasePool({connectionString:env.DATABASE_URL,max:3,connectionTimeoutMillis:10000,...(env.DATABASE_SSL_CA?{ssl:{ca:env.DATABASE_SSL_CA.replaceAll('\\n','\n'),rejectUnauthorized:true}}:{})});
 return {
  close:()=>pool.end(),
  async history(){return(await pool.query('select message_id,farmer_id,channel,message_text,reply_text,booking_id,reply_status,created_at from public.agri_whatsapp_events order by created_at desc limit 100')).rows},
  async markReply(id,status){await pool.query('update public.agri_whatsapp_events set reply_status=$2 where message_id=$1',[id,status])},
  async process(actor,message,fn){
   const client=await pool.connect();
   try{
    await client.query('begin');
    const user=(await client.query("select id from public.app_users where id=$1 and is_active and role in ('staff','admin')",[actor])).rows[0];
    if(!user)throw Object.assign(Error('WhatsApp requires an active staff or administrator account.'),{status:403});
    await client.query("select pg_advisory_xact_lock(hashtextextended('wa-message:'||$1,0))",[message.id]);
    await client.query("select pg_advisory_xact_lock(hashtextextended('wa-session:'||$1,0))",[message.key]);
    const prior=(await client.query('select * from public.agri_whatsapp_events where message_id=$1',[message.id])).rows[0];
    if(prior){
     if(prior.channel_key!==message.key||prior.message_text!==message.text)throw Object.assign(Error('Message ID is already used by another request.'),{status:409});
     await client.query('commit');
     return{reply:prior.reply_text,bookingId:prior.booking_id,replyStatus:prior.reply_status,duplicate:true};
    }
    const state=(await client.query('select state from public.agri_whatsapp_sessions where channel_key=$1',[message.key])).rows[0]?.state||{};
    await client.query('set local role agri_runtime');
    await client.query("select set_config('app.user_id',$1,true)",[actor]);
    const rows={};
    for(const table of ['farmers','equipment','tariffs','bookings'])rows[table]=(await client.query('select * from public.agri_'+table+' order by id')).rows;
    const result=await fn(state,rows,async data=>{
     await client.query("select public.agri_apply_action('request',$1::jsonb)",[JSON.stringify(data)]);
     return(await client.query('select id from public.agri_bookings where created_by=$1 and farmer_id=$2 and equipment_id=$3 and created_at=transaction_timestamp() order by id desc limit 1',[actor,data.farmerId,data.equipmentId])).rows[0]?.id;
    });
    await client.query('reset role');
    await client.query('insert into public.agri_whatsapp_sessions(channel_key,state) values($1,$2::jsonb) on conflict(channel_key) do update set state=excluded.state,updated_at=now()',[message.key,JSON.stringify(result.state)]);
    const replyStatus=message.channel==='simulator'?'simulated':'pending';
    await client.query('insert into public.agri_whatsapp_events(message_id,channel_key,farmer_id,channel,message_text,reply_text,booking_id,reply_status) values($1,$2,$3,$4,$5,$6,$7,$8)',[message.id,message.key,result.farmerId||null,message.channel,message.text,result.reply,result.bookingId||null,replyStatus]);
    await client.query('commit');return{reply:result.reply,bookingId:result.bookingId||null,duplicate:false,replyStatus};
   }catch(error){try{await client.query('rollback')}catch{}throw error}finally{client.release(client.agriConnectionFailed===true)}
  }
 };
}
