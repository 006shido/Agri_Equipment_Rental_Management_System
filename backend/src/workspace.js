// Shape database rows for the existing UI. No fixture/localStorage fallback.
export function currentTariffs(tariffs, now=new Date()) {
 const today=now.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
 const applicable=tariffs.filter(t=>new Date(t.effective_from).toISOString().slice(0,10)<=today).sort((a,b)=>new Date(a.effective_from)-new Date(b.effective_from));
 return Object.values(Object.fromEntries(applicable.map(t=>[t.equipment_type,t])));
}
export function mapWorkspace(rows){const n=v=>Number(v||0),date=v=>v instanceof Date?v.toISOString():v,villages=new Map(rows.villages.map(v=>[v.id,v.name]));const payments=rows.payments.map(p=>({...p,invoiceId:p.invoice_id,amount:n(p.amount),date:date(p.paid_at)}));return {
farmers:rows.farmers.map(f=>({...f,village:villages.get(f.village_id)||'',fields:rows.fields.filter(x=>x.farmer_id===f.id).map(x=>({...x,acres:n(x.verified_acres),verified:!!x.verified_at}))})),
equipment:rows.equipment.map(e=>({...e,hours:n(e.hours),rate:n(e.daily_rate),power:e.type,symbol:'🚜'})),operators:rows.operators,
bookings:rows.bookings.map(b=>({...b,farmerId:b.farmer_id,equipmentId:b.equipment_id||null,operatorId:b.operator_id||null,type:b.equipment_type,start:date(b.scheduled_start||b.requested_start),end:date(b.scheduled_end||b.requested_end),rate:n(b.rate_snapshot),units:n(b.estimated_units),created:date(b.created_at)})),
jobs:rows.jobs.map(j=>({...j,bookingId:j.booking_id})),invoices:rows.invoices.map(i=>({...i,bookingId:rows.jobs.find(j=>j.id===i.job_id)?.booking_id,farmerId:i.farmer_id,total:n(i.subtotal)+n(i.tax_amount),paid:payments.filter(p=>p.invoiceId===i.id).reduce((s,p)=>s+p.amount,0)})),payments,
fuel:rows.fuel.map(f=>({...f,equipmentId:f.equipment_id,total:n(f.total),date:date(f.recorded_at),litres:n(f.litres)})),tools:rows.tool_checkouts.map(t=>({...t,equipmentId:t.equipment_id,farmerId:t.farmer_id,start:date(t.checked_out_at).slice(0,10),due:date(t.due_at).slice(0,10),deposit:n(t.deposit_received),rate:n(t.daily_rate),refund:n(t.refund)})),
maintenance:rows.maintenance.map(t=>({...t,equipmentId:t.equipment_id})),parts:rows.parts.map(p=>({...p,cost:n(p.unit_cost)})),subsidies:rows.subsidies,notifications:rows.notifications.map(x=>({...x,text:x.message,read:!!x.read_at,page:({Breakdown:2,Maintenance:7,Payment:8,Invoice:8,'Tool return':6})[x.category]??1})),
tariffs:Object.fromEntries(currentTariffs(rows.tariffs).map(t=>[t.equipment_type,n(t.rate)])),tariffDetails:Object.fromEntries(currentTariffs(rows.tariffs).map(t=>[t.equipment_type,{rate:n(t.rate),unit:t.billing_unit,deposit:n(t.deposit)}])),settings:{name:rows.settings[0]?.business_name||'Dharti Agri Rentals',currency:rows.settings[0]?.currency||'INR',timezone:rows.settings[0]?.timezone||'Asia/Kolkata'},villages:rows.villages};}
export const collections=['villages','farmers','fields','equipment','operators','tariffs','bookings','jobs','invoices','payments','fuel','tool_checkouts','maintenance','parts','subsidies','notifications','settings'];
export const customerCollections=new Set(['villages','farmers','fields','equipment','tariffs','bookings','invoices','payments','tool_checkouts','notifications','settings']);
