export async function rentalPayment(pool,userId,data){
 const {equipmentId,start,end}=data||{};
 const units=Number(data?.units);
 const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
 if(typeof equipmentId!=='string'||!equipmentId.trim())fail(400,'Select equipment before checking availability.');
 if(typeof start!=='string'||!Number.isFinite(Date.parse(start)))fail(400,'Enter a valid rental start date and time.');
 if(typeof end!=='string'||!Number.isFinite(Date.parse(end)))fail(400,'Enter a valid rental end date and time.');
 if(Date.parse(start)<Date.now())fail(400,'The rental start is in the past. Select a future start date and time.');
 if(Date.parse(end)<=Date.parse(start))fail(400,'The end date and time must be later than the start.');
 if(!Number.isFinite(units)||units<=0)fail(400,'Enter a rental quantity greater than zero.');
 const result=await pool.query(`select e.id,e.name,e.type,t.rate,t.billing_unit,
 exists(select 1 from public.agri_farmers where user_id=$1) as linked,
 e.status='Available'
 and not exists(select 1 from public.agri_reservations r where r.equipment_id=e.id and r.active and r.starts_at < $4::timestamptz+interval '1 hour' and r.reserved_until > $3::timestamptz)
 and not exists(select 1 from public.agri_bookings b where b.equipment_id=e.id and b.status in ('Confirmed','In progress') and coalesce(b.scheduled_start,b.requested_start)<$4::timestamptz+interval '1 hour' and coalesce(b.scheduled_end,b.requested_end)+interval '1 hour'>$3::timestamptz)
 and not exists(select 1 from public.agri_maintenance m where m.equipment_id=e.id and m.status<>'Completed') as available
 from public.agri_equipment e left join lateral(select rate,billing_unit from public.agri_tariffs where equipment_type=e.type and effective_from<=current_date order by effective_from desc limit 1)t on true where e.id=$2`,[userId,equipmentId,start,end]);
 const row=result.rows[0];
 if(!row)fail(404,'Equipment not found.');
 if(!row.linked)fail(403,'Contact staff to link your farmer profile first.');
 if(!row.available)fail(409,'This equipment is unavailable for the selected dates. Choose another machine or date.');
 if(row.type==='Small Tools'||!(Number(row.rate)>0))fail(409,'Contact staff to arrange the tariff and deposit for this equipment.');
 const billedUnits=row.billing_unit==='hour'?(Date.parse(end)-Date.parse(start))/3600000:row.billing_unit==='day'?Math.ceil((Date.parse(end)-Date.parse(start))/86400000):units;
 const amount=Math.round(Number(row.rate)*billedUnits*100)/100;
 if(!Number.isFinite(amount)||amount<=0||amount>100000)fail(400,'Contact staff to arrange payment for this rental amount.');
 const upiUri='upi://pay?'+new URLSearchParams({pa:'abhinavaby07@oksbi',am:amount.toFixed(2),cu:'INR',tn:`AgriRent ${row.id} ${start.slice(0,10)}`});
 return {available:true,amount,units:billedUnits,rate:Number(row.rate),unit:row.billing_unit,upiUri,checkedAt:new Date().toISOString()};
}
