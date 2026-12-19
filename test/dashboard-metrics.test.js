import assert from 'node:assert/strict';
import {test} from 'node:test';
import {activeBookingCount,bookingMetrics,fleetMetrics} from '../src/dashboard-metrics.js';

test('counts only confirmed and in-progress bookings as active', () => {
  const bookings = [
    {status: 'New'},
    {status: 'In review'},
    {status: 'Waitlisted'},
    {status: 'Confirmed'},
    {status: 'In progress'},
    {status: 'Completed'},
    {status: 'Cancelled'}
  ];

  assert.equal(activeBookingCount(bookings), 2);
});

test('new WhatsApp requests increase totals and pending counts before farmer review',()=>{
 const bookings=[{id:'B1',status:'New'},{id:'B2',status:'Confirmed'},{id:'B3',status:'Completed'}];
 const metrics=bookingMetrics(bookings,[{id:'WA1',status:'Needs review',bookingId:null}]);
 assert.equal(metrics.total,4);assert.equal(metrics.active,1);assert.equal(metrics.pending,2);assert.equal(metrics.closed,1);assert.equal(metrics.whatsappPending,1);assert.equal(metrics.activePercent,25);
});

test('reviewing a WhatsApp request does not double-count its linked booking',()=>{
 const before=bookingMetrics([],[{id:'WA1',status:'Needs review'}]);
 const after=bookingMetrics([{id:'B1',status:'New'}],[{id:'WA1',status:'Reviewed',bookingId:'B1'}]);
 assert.equal(before.total,after.total);assert.equal(after.pending,1);assert.equal(after.whatsappPending,0);
 assert.deepEqual(bookingMetrics(),{total:0,active:0,pending:0,closed:0,awaitingReview:0,whatsappPending:0,activePercent:0});
});

test('fleet counts busy machines once, includes maintenance and tool checkout, and ignores requests awaiting confirmation',()=>{
 const now=new Date('2026-12-20T10:00:00Z');
 const equipment=[{id:'E1',status:'Available'},{id:'E2',status:'Under maintenance'},{id:'E3',status:'Available'},{id:'T1',status:'Available'}];
 const bookings=[{equipmentId:'E1',status:'Confirmed',start:'2026-12-20T09:00Z',end:'2026-12-20T11:00Z'},{equipmentId:'E1',status:'In progress'},{equipmentId:'E3',status:'New'}];
 assert.deepEqual(fleetMetrics(equipment,bookings,[{equipmentId:'T1',status:'Checked out'}],now),{total:4,available:1,unavailable:3,availablePercent:25});
});

test('future bookings do not consume current availability and the travel buffer expires',()=>{
 const equipment=[{id:'E1',status:'Available'}],booking={equipmentId:'E1',status:'Confirmed',start:'2026-12-20T09:00Z',end:'2026-12-20T11:00Z'};
 assert.equal(fleetMetrics(equipment,[booking],[],new Date('2026-12-20T08:00Z')).available,1);
 assert.equal(fleetMetrics(equipment,[booking],[],new Date('2026-12-20T11:30Z')).available,0);
 assert.equal(fleetMetrics(equipment,[booking],[],new Date('2026-12-20T12:00Z')).available,1);
});
