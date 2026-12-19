import PaymentProof from './PaymentProof';
import React,{useState} from 'react';
import QRCode from 'qrcode';
import {api} from './api';
export default function RentalCheckout({equipment,onSaved}:any){
 const[quote,setQuote]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const initialStart=new Date();initialStart.setDate(initialStart.getDate()+1);initialStart.setHours(9,0,0,0);
 const localInput=(d:Date)=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
 const[start,setStart]=useState(()=>localInput(initialStart)),[end,setEnd]=useState(()=>localInput(new Date(initialStart.getTime()+3*3600000)));
 return <><h2>Request {equipment.name}</h2><p>Choose your dates to check database availability and pay by UPI.</p>
 <form onChange={()=>{setQuote(null);setError('')}} onSubmit={async e=>{e.preventDefault();if(busy||quote)return;setBusy(true);setError('');try{
 const f=Object.fromEntries(new FormData(e.currentTarget));
 if(!Number.isFinite(Date.parse(String(f.start))))throw Error('Enter a valid start date and time.');
 if(Date.parse(String(f.start))<Date.now())throw Error('The start time is in the past. Choose a future start time.');
 if(!Number.isFinite(Date.parse(String(f.end)))||Date.parse(String(f.end))<=Date.parse(String(f.start)))throw Error('Choose an end date and time later than the start.');
 if(!Number.isFinite(Number(f.units))||Number(f.units)<=0)throw Error('Enter a quantity greater than zero.');
 const data={equipmentId:equipment.id,start:new Date(String(f.start)).toISOString(),end:new Date(String(f.end)).toISOString(),units:Number(f.units)};
 const payment=await api('/rental-payment',{method:'POST',body:JSON.stringify(data)});
 const qr=await QRCode.toDataURL(payment.upiUri,{width:260,margin:2});
 const saved=await api('/actions',{method:'POST',body:JSON.stringify({action:'request',data:{...data,units:payment.units}})});
 const booking=saved.bookings.filter((b:any)=>b.equipmentId===data.equipmentId&&Date.parse(b.start)===Date.parse(data.start)&&Date.parse(b.end)===Date.parse(data.end)).at(-1);if(!booking)throw Error('Request saved. Open Rentals to upload proof.');await onSaved(saved);setQuote({...payment,qr,bookingId:booking.id});
 }catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>
 <fieldset disabled={busy||!!quote} style={{border:0,padding:0,margin:0}}><div className="auth-fields"><label>Start<input name="start" type="datetime-local" value={start} min={localInput(new Date(Date.now()+60000))} onChange={e=>{const value=e.target.value;setStart(value);if(value&&(!end||Date.parse(end)<=Date.parse(value)))setEnd(localInput(new Date(Date.parse(value)+3*3600000)))}} required/></label><label>End<input name="end" type="datetime-local" value={end} min={start?localInput(new Date(Date.parse(start)+60000)):undefined} onChange={e=>setEnd(e.target.value)} required/></label>{equipment.type==='Tractor'?<><input name="units" type="hidden" value="1"/><p>Hours and price are calculated from the selected start and end times.</p></>:<label>Estimated acres<input name="units" type="number" min="0.1" step="0.1" defaultValue="1" required/></label>}</div><small>Times shown in your device timezone: {Intl.DateTimeFormat().resolvedOptions().timeZone}. Dates are sent with their timezone to the server.</small></fieldset>
 {error&&<p role="alert">{error}</p>}{!quote&&<button className="lime" disabled={busy}>{busy?'Checking availability…':'Check availability & pay'}</button>}
 </form>{quote&&<section className="customer-payment" aria-label="Rental payment"><h3>Available · ₹{quote.amount.toLocaleString('en-IN')}</h3><p>Request saved. Pay to abhinavaby07@oksbi.</p><img src={quote.qr} width="260" height="260" alt="Scan with Google Pay to pay for your rental"/><a className="lime" href={quote.upiUri}>Pay with Google Pay / UPI</a><p>Availability checked at {new Date(quote.checkedAt).toLocaleTimeString()}. The request does not hold equipment. Staff verify receipt and confirm the booking; opening the app does not mark it paid.</p><PaymentProof bookingId={quote.bookingId}/></section>}</>;
}
