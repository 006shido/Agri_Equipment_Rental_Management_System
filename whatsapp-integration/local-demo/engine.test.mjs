import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState, handleMessage } from './engine.mjs';
const now = new Date('2026-12-19T10:00:00Z');
function send(s,text,id,from='demo-farmer-1') { return handleMessage(s,{text,id,from},now); }
test('free-form Hindi request asks for village and waits for confirmation', () => {
  const state = freshState();
  assert.match(send(state, 'कल ३ घंटे के लिए ट्रैक्टर चाहिए', 'intent-1').reply, /गाँव/);
  const summary = send(state, 'Sehore', 'intent-2').reply;
  assert.match(summary, /20 12 2026/);
  assert.match(summary, /₹3000/);
  assert.equal(state.bookings.length, 0);
  assert.match(send(state, 'YES', 'intent-3').reply, /पुष्टि हो गई/);
  assert.equal(state.bookings.length, 1);
});

test('free-form request with mismatched units asks for the correct quantity', () => {
  const state = freshState();
  send(state, 'Need a tractor for 5 acres tomorrow', 'intent-1');
  assert.match(send(state, 'Sehore', 'intent-2').reply, /घंटे/);
  assert.match(send(state, '3', 'intent-3').reply, /20 12 2026/);
});
test('guided booking and duplicate protection', () => {
  const s = freshState();
  ['hi','1','Sehore','3','2026-12-20','YES'].forEach((v,i)=>send(s,v,'m'+i));
  assert.equal(s.bookings.length,1); assert.equal(s.bookings[0].amount,2700);
  assert.equal(send(s,'YES','m5').duplicate,true); assert.equal(s.bookings.length,1);
});
test('invalid date and unavailable machine are handled', () => {
  const s = freshState();
  s.bookings.push({machineId:'SD-01',date:'2026-12-20'},{machineId:'SD-02',date:'2026-12-20'});
  ['hi','1','Village','2','2026-02-31'].forEach((v,i)=>send(s,v,'a'+i));
  assert.equal(s.sessions['demo-farmer-1'].step,'date');
  send(s,'2026-12-20','a5'); send(s,'YES','a6');
  assert.equal(s.sessions['demo-farmer-1'].step,'date'); assert.equal(s.bookings.length,2);
});
test('farmers have separate sessions', () => {
  const s = freshState(); send(s,'hi','one'); send(s,'hi','two','demo-farmer-2');
  send(s,'2','three'); assert.equal(s.sessions['demo-farmer-1'].step,'village');
  assert.equal(s.sessions['demo-farmer-2'].step,'machine');
});


test('accepts day month year and rejects invalid calendar dates', () => {
  const s = freshState();
  ['hi','1','Sehore','3'].forEach((v,i)=>send(s,v,'date-'+i));
  assert.match(s.messages.at(-1).reply,/DD MM YYYY/);
  send(s,'31 02 2027','bad-date');
  assert.equal(s.sessions['demo-farmer-1'].step,'date');
  send(s,'25 12 2026','good-date');
  assert.equal(s.sessions['demo-farmer-1'].draft.date,'2026-12-25');
  assert.match(s.messages.at(-1).reply,/25 12 2026/);
  send(s,'YES','date-confirm');
  assert.equal(s.bookings[0].date,'2026-12-25');
  assert.match(s.messages.at(-1).reply,/25 12 2026/);
});



test('reports the specific date when every machine is booked', () => {
  const s = freshState();
  s.bookings.push({machineId:'SD-01',date:'2026-12-25',status:'confirmed'},
                  {machineId:'SD-02',date:'2026-12-25',status:'confirmed'});
  ['hi','1','Sehore','3','25 12 2026'].forEach((v,i)=>send(s,v,'busy-'+i));
  assert.equal(s.sessions['demo-farmer-1'].step,'date');
  assert.match(s.messages.at(-1).reply,/25 12 2026/);
  assert.match(s.messages.at(-1).reply,/पहले से बुक/);
  assert.doesNotMatch(s.messages.at(-1).reply,/पुष्टि हो गई/);
  send(s,'26 12 2026','new-date'); send(s,'YES','new-confirm');
  assert.equal(s.bookings.length,3);
  assert.equal(s.bookings.at(-1).date,'2026-12-26');
});

test('rechecks availability after a quote and explains maintenance', () => {
  const s = freshState();
  ['hi','2','Sehore','4','25 12 2026'].forEach((v,i)=>send(s,v,'quote-'+i));
  s.blocks = [{machineId:'TR-01',date:'2026-12-25',reason:'Engine service'}];
  send(s,'YES','late-confirm');
  assert.equal(s.bookings.length,0);
  assert.equal(s.sessions['demo-farmer-1'].step,'date');
  assert.match(s.messages.at(-1).reply,/रखरखाव/);
  assert.match(s.messages.at(-1).reply,/Engine service/);
});

test('cancelled reservations do not block equipment', () => {
  const s = freshState();
  s.bookings.push({machineId:'TR-01',date:'2026-12-25',status:'cancelled'});
  ['hi','2','Sehore','4','25 12 2026','YES'].forEach((v,i)=>send(s,v,'cancelled-'+i));
  assert.equal(s.bookings.length,2);
  assert.equal(s.bookings.at(-1).status,'confirmed');
});
