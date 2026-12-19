import {test} from 'node:test';
import assert from 'node:assert/strict';
import {acceptSession,persistChanges} from './remote.js';
import {seed,transition,approveJob} from './store.js';

test('work approval saves the job approval action rather than an invalid Completed booking transition',async t=>{
 const before=seed();before.bookings.push({id:'B1',equipmentId:'EQ-T-1',farmerId:'FR-1021',type:'Tractor',rate:1000,status:'In progress'});before.jobs.push({id:'J1',bookingId:'B1',status:'In progress'});
 const after=structuredClone(before);approveJob(after,'J1',{startMeter:10,endMeter:12,acres:0,notes:'Reviewed'});
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;acceptSession(null)});
 let sent;globalThis.fetch=async(url,opts)=>{sent=JSON.parse(opts.body);return Response.json({saved:true})};acceptSession({access_token:'test-only'});
 await persistChanges(before,after);assert.equal(sent.action,'approve-job');assert.equal(sent.data.id,'J1');assert.equal(sent.data.endMeter,12);
});

test('starting a confirmed booking creates a job through the start action',async t=>{
 const before=seed();before.bookings.push({id:'B1',status:'Confirmed'});const after=structuredClone(before);transition(after,'B1','In progress');
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;acceptSession(null)});let sent;
 globalThis.fetch=async(url,opts)=>{sent=JSON.parse(opts.body);return Response.json({saved:true})};acceptSession({access_token:'test-only'});
 await persistChanges(before,after);assert.equal(sent.action,'start');assert.equal(sent.data.bookingId,'B1');
});
