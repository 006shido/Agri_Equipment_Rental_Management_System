import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizePhoneInput} from '../src/phone-input.js';

test('phone input keeps only the first ten digits', () => {
  assert.equal(normalizePhoneInput('abc1234567890'), '1234567890');
  assert.equal(normalizePhoneInput('12345678901234'), '1234567890');
});
