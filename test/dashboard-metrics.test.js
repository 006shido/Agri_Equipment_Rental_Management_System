import assert from 'node:assert/strict';
import {test} from 'node:test';
import {activeBookingCount} from '../src/dashboard-metrics.js';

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
