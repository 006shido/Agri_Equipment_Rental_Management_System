const fail=(status,message)=>Object.assign(Error(message),{status});

export async function loadGuestRequests(pool,userId){
 try{
  return(await pool.query(`select r.id,r.contact_name,r.contact_phone,r.village,r.equipment_id,
   r.requested_start,r.requested_end,r.units,r.status,r.created_at,r.booking_id
   from public.agri_whatsapp_guest_requests r
   where exists(select 1 from public.app_users u where u.id=$1 and u.is_active and u.role in ('staff','admin'))
   order by r.created_at desc`,[userId])).rows;
 }catch(e){if(e.code==='42P01')return[];throw e}
}

export function withGuestRequests(workspace,requests,eventLinks=[]){
 const links=new Map(requests.filter(r=>r.booking_id).map(r=>[r.booking_id,r.id]));
 return{...workspace,
  bookings:workspace.bookings.map(b=>links.has(b.id)?{...b,source:'WhatsApp',guestRequestId:links.get(b.id)}:eventLinks.some(e=>e.booking_id===b.id)?{...b,source:'WhatsApp'}:b),
  guestRequests:requests.map(r=>({id:r.id,contactName:r.contact_name,contactPhone:r.contact_phone,village:r.village,
   equipmentId:r.equipment_id,start:r.requested_start,end:r.requested_end,units:Number(r.units),
   status:r.status,created:r.created_at,bookingId:r.booking_id||null,source:'WhatsApp'}))};
}

export async function convertGuestRequest(pool,userId,requestId,farmerId,contact={}){
 const client=await pool.connect();
 try{
  await client.query('begin');
  const actor=(await client.query("select id from public.app_users where id=$1 and is_active and role in ('staff','admin')",[userId])).rows[0];
  if(!actor)throw fail(403,'Only staff or administrators may review WhatsApp requests.');
  const request=(await client.query('select * from public.agri_whatsapp_guest_requests where id=$1 for update',[requestId])).rows[0];
  if(!request)throw fail(404,'WhatsApp request not found.');
  if(request.booking_id){await client.query('commit');return request.booking_id}
  if(request.status!=='Needs review')throw fail(409,'This request has already been reviewed.');
  if(farmerId==='from-whatsapp'){
   const name=String(contact.name??request.contact_name).trim(),village=String(contact.village??request.village??'').trim();
   if(name.length<2||name.length>100||!village||village.length>100)throw fail(400,'Verify the WhatsApp customer name and village before approving.');
   request.contact_name=name;request.village=village;
   await client.query("select pg_advisory_xact_lock(hashtextextended('wa-village:'||$1,0))",[village]);
   await client.query("insert into public.agri_villages(id,name) select 'WA-V-'||gen_random_uuid()::text,$1 where not exists(select 1 from public.agri_villages where name=$1)",[village]);
  }
  await client.query('set local role agri_runtime');
  await client.query("select set_config('app.user_id',$1,true)",[userId]);
  if(farmerId==='from-whatsapp'){
   if(!request.contact_name?.trim()||!/^\d{10}$/.test(request.contact_phone)||!request.village?.trim())throw fail(400,'The WhatsApp request must contain a name, ten-digit phone and village.');
   await client.query("select pg_advisory_xact_lock(hashtextextended('wa-farmer:'||$1,0))",[request.contact_phone]);
   const matches=(await client.query('select id from public.agri_farmers where phone=$1',[request.contact_phone])).rows;
   if(matches.length)throw fail(409,'A farmer already uses this phone number. Select the matching existing farmer after verification.');
   await client.query("select public.agri_apply_action('farmer',$1::jsonb)",[JSON.stringify({name:request.contact_name,phone:request.contact_phone,village:request.village,language:'Hindi'})]);
   const created=(await client.query('select id from public.agri_farmers where phone=$1',[request.contact_phone])).rows;
   if(created.length!==1)throw fail(409,'Could not identify the new farmer safely.');
   farmerId=created[0].id;
  }
  if(!(await client.query('select id from public.agri_farmers where id=$1',[farmerId])).rowCount)throw fail(400,'Choose an existing farmer after verifying the contact details.');
  await client.query("select public.agri_apply_action('request',$1::jsonb)",[JSON.stringify({farmerId,equipmentId:request.equipment_id,start:request.requested_start,end:request.requested_end,units:Number(request.units)})]);
  const booking=(await client.query('select id from public.agri_bookings where created_by=$1 and farmer_id=$2 and equipment_id=$3 and created_at=transaction_timestamp() order by id desc limit 1',[userId,farmerId,request.equipment_id])).rows[0];
  if(!booking)throw Error('Booking could not be saved.');
  await client.query('reset role');
  await client.query("update public.agri_bookings set status='In review' where id=$1 and status='New'",[booking.id]);
  await client.query("insert into public.agri_booking_history(booking_id,actor_id,event) values($1,$2,'WhatsApp request approved for scheduling')",[booking.id,userId]);
  await client.query("update public.agri_whatsapp_guest_requests set booking_id=$2,status='Reviewed' where id=$1",[requestId,booking.id]);
  await client.query('commit');return booking.id;
 }catch(e){await client.query('rollback');throw e}finally{client.release()}
}
