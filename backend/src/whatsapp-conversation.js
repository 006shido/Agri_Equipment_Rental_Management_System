import {freshState,handleMessage} from '../../whatsapp-integration/local-demo/engine.mjs';
import {indiaDate} from '../../whatsapp-integration/local-demo/request.mjs';
import {currentTariffs} from './workspace.js';

const types={'Seed Drill':'seed drill',Tractor:'tractor + rotavator',Harvester:'combine harvester'};
export function matchFarmer(farmers,sender){
 const digits=sender.replace(/\D/g,'');
 if(!/^91[6-9]\d{9}$/.test(digits))return null;
 const matches=farmers.filter(f=>{const p=String(f.phone||'').replace(/\D/g,'');return[p,'91'+p,'91'+p.replace(/^0/,'')].includes(digits)});
 return matches.length===1?matches[0]:null;
}

export async function processConversation(saved,rows,message,createBooking,now=new Date()){
 const farmer=message.channel==='simulator'?rows.farmers.find(f=>f.id===message.farmerId):matchFarmer(rows.farmers,message.sender);
 if(!farmer)return{state:saved,reply:'आपका नंबर किसी एक किसान खाते से नहीं मिला। कृपया व्यवसाय से अपना किसान खाता लिंक करवाएँ।'};
 const state=freshState();state.sessions[message.key]=structuredClone(saved.session||{step:'start'});
 const tariffs=new Map(currentTariffs(rows.tariffs,now).map(t=>[t.equipment_type,t]));
 state.equipment=rows.equipment.filter(e=>types[e.type]&&tariffs.has(e.type)).map(e=>{
  const tariff=tariffs.get(e.type);const correctUnit=tariff.billing_unit===(e.type==='Tractor'?'hour':'acre');
  return{id:e.id,type:types[e.type],rate:Number(tariff.rate),unit:tariff.billing_unit,status:e.status==='Available'&&correctUnit?'available':'unavailable'};
 });
 // Compare only the requested day; do not expand long reservations into dates.
 const currentSession=state.sessions[message.key];
 const dateInput=message.text.trim();
 const dmy=dateInput.match(/^(\d{2})[ \/.-](\d{2})[ \/.-](\d{4})$/);
 const requestedDate=currentSession.step==='date'?(dmy?`${dmy[3]}-${dmy[2]}-${dmy[1]}`:dateInput):currentSession.draft?.date;
 state.bookings=rows.bookings.filter(b=>['Confirmed','In progress'].includes(b.status)&&requestedDate&&indiaDate(new Date(b.scheduled_start||b.requested_start))<=requestedDate&&indiaDate(new Date(b.scheduled_end||b.requested_end))>=requestedDate).map(b=>({machineId:b.equipment_id,date:requestedDate,status:'confirmed'}));
 const priorCount=state.bookings.length;
 const result=handleMessage(state,{id:message.id,from:message.key,text:message.text},now);
 let bookingId=null;
 if(state.bookings.length>priorCount){
  const draft=state.bookings.at(-1);
  const start=new Date(draft.date+'T09:00:00+05:30');
  // Acreage is not a duration. The requested window is reviewed by staff.
  const duration=draft.unit==='hour'?draft.quantity:8;
  if(duration>15||start<=now)throw Object.assign(Error('Choose a future date and at most 15 hours per day. Staff can arrange longer jobs.'),{status:400});
  bookingId=await createBooking({farmerId:farmer.id,equipmentId:draft.machineId,start:start.toISOString(),end:new Date(start.getTime()+duration*3600000).toISOString(),units:draft.quantity});
  if(!bookingId)throw Error('Booking request was not saved.');
  result.reply=`आपका अनुरोध ${bookingId} दर्ज हो गया है। अनुमानित राशि ₹${draft.amount}। समय और उपलब्धता की पुष्टि कर्मचारी करेंगे।`;
 }else if(state.sessions[message.key].step==='confirm'){
  result.reply+='\nयह केवल अनुरोध है। कर्मचारी समय और उपलब्धता की पुष्टि करेंगे।';
 }
 if(['cancel','रद्द','reset'].includes(message.text.trim().toLowerCase()))result.reply='अधूरा अनुरोध हटाया गया। पहले से जमा बुकिंग नहीं बदली गई। नई बातचीत के लिए hi भेजें।';
 return{state:{session:state.sessions[message.key]},reply:result.reply,bookingId,farmerId:farmer.id};
}
