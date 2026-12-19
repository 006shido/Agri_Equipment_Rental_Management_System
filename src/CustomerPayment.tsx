import React,{useState} from 'react';
import QRCode from 'qrcode';
import {api} from './api';
import './customer-payment.css';

const payee='abhinavaby07@oksbi';
export default function CustomerPayment({invoiceId}:{invoiceId:string}){
 const[state,setState]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function prepare(){
  setBusy(true);setState(null);setError('');
  try{
   // Re-read the authenticated, role-filtered workspace before offering payment.
   const db=await api('/workspace');
   if(db.role!=='customer')throw Error('Payments are available only in your customer account.');
   const invoice=db.invoices.find((i:any)=>i.id===invoiceId);
   if(!invoice)throw Error('This invoice is no longer available for your account.');
   const booking=db.bookings.find((b:any)=>b.id===invoice.bookingId);
   if(!booking||!['Confirmed','In progress','Completed'].includes(booking.status))throw Error('Payment opens after staff confirm your rental and issue an invoice. Contact staff for this invoice.');
   const amount=Math.round((Number(invoice.total)-Number(invoice.paid))*100)/100;
   if(!Number.isFinite(amount)||amount<=0)throw Error('This invoice has no outstanding balance.');
   const params=new URLSearchParams({pa:payee,cu:'INR',am:amount.toFixed(2),tn:`AgriRent invoice ${invoice.id}`});
   const uri='upi://pay?'+params.toString();
   const qr=await QRCode.toDataURL(uri,{width:280,margin:2,errorCorrectionLevel:'M'});
   setState({amount,uri,qr});
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <div className="customer-payment">
  <button className="lime" disabled={busy} onClick={prepare}>{busy?'Checking invoice…':state?'Refresh payment details':'Pay outstanding balance'}</button>
  {error&&<p role="alert">{error}</p>}
  {state&&<section aria-label={`UPI payment for ${invoiceId}`}>
   <h4>Pay ₹{state.amount.toLocaleString('en-IN',{minimumFractionDigits:2})}</h4>
   <p>Invoice {invoiceId}</p><img src={state.qr} alt={`Scan with Google Pay or another UPI app to pay invoice ${invoiceId}`} width="280" height="280"/>
   <p>UPI ID: <strong>{payee}</strong></p>
   <a className="lime" href={state.uri}>Pay with Google Pay / UPI app</a>
   <p>On a computer, scan this QR with Google Pay. On mobile, choose your installed UPI app. Check the recipient and amount before authorizing.</p>
   <small>Opening the app does not confirm payment. Share your transaction reference with staff; your balance updates after they verify and record receipt.</small>
  </section>}
 </div>
}
