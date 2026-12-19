let token='';const paymentRetries=new Map();const api=import.meta.env?.VITE_API_URL||'/api';
export function acceptSession(value){token=value?.access_token||''}
export async function call(path,body){if(!token)throw Error('Open this module from the signed-in main workspace.');const r=await fetch(api+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error(data.error||'Database request failed');return data}
export async function persistChanges(before,after){let command;
for(const key of ['farmers','equipment','fuel','maintenance','tools','bookings','payments','jobs']){const added=after[key].find(x=>!before[key].some(p=>p.id===x.id));if(added){let retryKey;if(key==='payments'){const signature=JSON.stringify([added.id,added.invoiceId,added.amount,added.method]);if(!paymentRetries.has(signature))paymentRetries.set(signature,crypto.randomUUID());retryKey=paymentRetries.get(signature)}command={action:{farmers:'farmer',equipment:'equipment',fuel:'fuel',maintenance:'maintenance',tools:'tool',bookings:'request',payments:'payment',jobs:'start'}[key],data:{...added,...(key==='bookings'?{start:new Date(added.start).toISOString(),end:new Date(added.end).toISOString()}:{}),...(retryKey?{retryKey}:{})}};break}}
if(!command){const j=after.jobs.find(x=>before.jobs.find(p=>p.id===x.id)?.status!==x.status);if(j)command={action:'approve-job',data:j}}
if(!command){const b=after.bookings.find(x=>before.bookings.find(p=>p.id===x.id)?.status!==x.status);if(b)command={action:'booking-status',data:b}}
if(!command){const t=after.tools.find(x=>before.tools.find(p=>p.id===x.id)?.status!==x.status);if(t)command={action:'return-tool',data:t}}
if(!command){const t=after.maintenance.find(x=>before.maintenance.find(p=>p.id===x.id)?.status!==x.status);if(t)command={action:'complete-maintenance',data:t}}
if(!command){const e=after.equipment.find(x=>before.equipment.find(p=>p.id===x.id)?.status!==x.status);if(e)command={action:'breakdown',data:e}}
if(!command){const f=after.farmers.find(x=>x.fields.length>(before.farmers.find(p=>p.id===x.id)?.fields.length||0));if(f)command={action:'field',data:{...f.fields.at(-1),farmerId:f.id}}}
if(!command&&before.settings.name!==after.settings.name)command={action:'settings',data:after.settings};
if(!command&&JSON.stringify(before.notifications)!==JSON.stringify(after.notifications))command={action:'read-notifications',data:{}};
if(!command)throw Error('No supported database change found.');return call('/actions',command)}
