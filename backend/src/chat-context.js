import {currentTariffs} from './workspace.js';
export async function chatContext(tx,role){
 const selected=['equipment','tariffs','bookings',...(role==='staff'||role==='admin'?['jobs','operators','maintenance','tool_checkouts']:[])];
 const data=tx.snapshot?await tx.snapshot(selected):Object.fromEntries(await Promise.all(selected.map(async c=>[c,await tx.list(c)])));
 const counts=rows=>(rows||[]).reduce((out,row)=>{out[row.status||'Unknown']=(out[row.status||'Unknown']||0)+1;return out},{});
 return {role,bookingCounts:counts(data.bookings),jobCounts:counts(data.jobs),maintenanceCounts:counts(data.maintenance),toolCounts:counts(data.tool_checkouts),
 equipment:(data.equipment||[]).slice(0,30).map(e=>({id:e.id,name:e.name,type:e.type,status:e.status})),
 tariffs:currentTariffs(data.tariffs||[]).map(t=>({type:t.equipment_type,rate:t.rate,unit:t.billing_unit,deposit:t.deposit})),
 bookings:(data.bookings||[]).slice(-15).map(b=>({id:b.id,type:b.equipment_type,status:b.status,equipmentId:b.equipment_id,operatorId:b.operator_id,start:b.scheduled_start||b.requested_start,end:b.scheduled_end||b.requested_end})),
 jobs:(data.jobs||[]).slice(-15).map(j=>({id:j.id,bookingId:j.booking_id,status:j.status})),
 maintenance:(data.maintenance||[]).slice(-15).map(m=>({id:m.id,equipmentId:m.equipment_id,status:m.status,issue:m.issue})),
 operators:(data.operators||[]).slice(0,20).map(o=>({id:o.id,status:o.status})),
 tools:(data.tool_checkouts||[]).slice(-15).map(t=>({id:t.id,equipmentId:t.equipment_id,status:t.status,due:t.due_at})),
 permissions:role==='staff'?'Use Bookings, Schedule & Queue, Equipment, Field Jobs & Fuel, Tool Rentals, Maintenance & Parts. Approve incoming rental requests in Bookings, schedule resources, start jobs and record fuel. Review payment proof in Bookings. No WhatsApp tab or Finances access. Administrators approve completed work, manage the fleet and record verified payments. Never tell staff to approve jobs or record payments.':role==='customer'?'Browse equipment, request rentals and upload payment proof. No staff or admin operations.':'Administrator: manage fleet and settings, approve completed work, review proofs and record verified payments in Finances.'};
}
