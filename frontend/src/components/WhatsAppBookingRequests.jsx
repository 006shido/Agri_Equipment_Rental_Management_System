import React,{useState} from 'react';
import {call} from '../services/remote';

export default function WhatsAppBookingRequests({requests=[],db,onConverted,query='',filter='All'}){
 const[selected,setSelected]=useState(null),[farmerId,setFarmerId]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const pending=requests.filter(r=>!r.bookingId&&!db.bookings.some(b=>b.guestRequestId===r.id));
 const visible=pending.filter(r=>[r.id,r.contactName,r.contactPhone,r.village,r.status,db.equipment.find(e=>e.id===r.equipmentId)?.name].join(' ').toLowerCase().includes(query.trim().toLowerCase())&&(filter==='All'||filter===r.status));

 const time=value=>new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
 async function convert(e){e.preventDefault();if(busy||!farmerId)return;setBusy(true);setError('');try{
  const workspace=await call('/integrations/whatsapp/requests/'+encodeURIComponent(selected.id)+'/booking',{farmerId});
  onConverted(workspace);setSelected(null);
 }catch(e){setError(e.message)}finally{setBusy(false)}}
 return <section aria-label="WhatsApp booking requests" style={{marginBottom:28}}>
  <div className="section-head"><div><h2>WhatsApp booking requests</h2><p>{pending.length} awaiting review · updates automatically</p></div></div>
  <div className="table-scroll"><table><thead><tr>{['Request','Customer','Village','Equipment','Requested time','Quantity','Status','Action'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={r.id}><td>{r.id}</td><td>{r.contactName}<br/><small>{r.contactPhone}</small></td><td>{r.village||'Not provided'}</td><td>{db.equipment.find(e=>e.id===r.equipmentId)?.name||r.equipmentId}</td><td>{time(r.start)}</td><td>{r.units}</td><td><span className="badge">Needs review · WhatsApp</span></td><td><button className="button secondary" onClick={()=>{setSelected(r);setFarmerId('');setError('')}}>Review request</button></td></tr>)}{!visible.length&&<tr><td colSpan={8}>No WhatsApp requests match these filters.</td></tr>}</tbody></table></div>
  {selected&&<div className="overlay"><section className="dialog" role="dialog" aria-modal="true" aria-label="Review WhatsApp request"><header><h2>Review WhatsApp request</h2><button disabled={busy} onClick={()=>setSelected(null)} aria-label="Close WhatsApp request">×</button></header><p><strong>{selected.contactName}</strong> · {selected.contactPhone} · {selected.village}</p><p>{time(selected.start)} → {time(selected.end)} · {selected.units} rental units</p><p>Verify the visitor’s contact details, then choose their farmer record. Creating the booking adds a New request; machine and operator scheduling follow the usual confirmation process.</p><form onSubmit={convert}><label>Verified farmer<select required value={farmerId} onChange={e=>setFarmerId(e.target.value)} disabled={busy}><option value="">Choose a farmer</option>{db.farmers.map(f=><option key={f.id} value={f.id}>{f.name} · {f.phone} · {f.village}</option>)}</select></label>{!db.farmers.length&&<p>Add a farmer in Farmers & Fields first, then return to this request.</p>}{error&&<p role="alert">{error}</p>}<div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>setSelected(null)}>Back</button><button type="submit" className="button" disabled={busy||!farmerId}>{busy?'Creating…':'Create booking request'}</button></div></form></section></div>}
 </section>;
}
