import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentWeekDailyTotals, smoothLinePath } from '../src/weekly-performance.js';

test('aggregates invoices by day for the current Monday-to-Sunday week', () => {
  const stamp = (day, hour = 12) => new Date(2026, 11, day, hour).toISOString();
  const invoices = [
    { created_at: stamp(14, 9), total: 1200 },
    { created_at: stamp(14, 16), total: 800 },
    { created_at: stamp(20), total: 900 },
    { created_at: stamp(13), total: 500 },
    { created_at: stamp(21), total: 700 }
  ];

  const totals = currentWeekDailyTotals(invoices, new Date(2026, 11, 16, 15));

  assert.equal(totals.length, 7);
  assert.deepEqual(totals.map(({ date }) => date.getDate()), [14, 15, 16, 17, 18, 19, 20]);
  assert.deepEqual(totals.map(({ total }) => total), [2000, 0, 0, 0, 0, 0, 900]);
});

test('creates a smooth curve that ends at every supplied daily value', () => {
  const path = smoothLinePath([
    { x: 0, y: 10 },
    { x: 10, y: 20 },
    { x: 20, y: 5 }
  ]);

  assert.match(path, /^M 0 10 C /);
  assert.equal((path.match(/ C /g) || []).length, 2);
  assert.ok(path.endsWith('20 5'));
});

test('returns an empty path when there are no points', () => {
  assert.equal(smoothLinePath([]), '');
});
