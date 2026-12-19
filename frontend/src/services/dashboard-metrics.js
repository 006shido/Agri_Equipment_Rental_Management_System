export function activeBookingCount(bookings=[]) {
 return bookings.filter(({status})=>status==='Confirmed'||status==='In progress').length;
}

export function bookingMetrics(bookings=[],guestRequests=[]) {
 const pendingGuests=guestRequests.filter(r=>!r.bookingId&&!r.booking_id&&r.status==='Needs review');
 const active=activeBookingCount(bookings);
 const pending=bookings.filter(b=>['New','In review','Waitlisted'].includes(b.status)).length+pendingGuests.length;
 const closed=bookings.filter(b=>['Completed','Cancelled'].includes(b.status)).length;
 return{total:bookings.length+pendingGuests.length,active,pending,closed,
  awaitingReview:bookings.filter(b=>b.status==='New').length+pendingGuests.length,
  whatsappPending:pendingGuests.length,
  activePercent:bookings.length+pendingGuests.length?Math.round(active/(bookings.length+pendingGuests.length)*100):0};
}

export function fleetMetrics(equipment=[],bookings=[],tools=[],now=Date.now()) {
 const instant=Number(new Date(now));
 const occupied=new Set();
 for(const booking of bookings){
  const start=Date.parse(booking.start),end=Date.parse(booking.end);
  if(booking.status==='In progress'||(booking.status==='Confirmed'&&start<=instant&&instant<end+3600000))occupied.add(booking.equipmentId);
 }
 for(const tool of tools)if(tool.status==='Checked out')occupied.add(tool.equipmentId);
 const available=equipment.filter(e=>e.status==='Available'&&!occupied.has(e.id)).length;
 return{total:equipment.length,available,unavailable:equipment.length-available,availablePercent:equipment.length?Math.round(available/equipment.length*100):0};
}
