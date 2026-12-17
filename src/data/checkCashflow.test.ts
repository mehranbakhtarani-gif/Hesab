import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateCheckCashflow,
  getCheckMonthLength,
  getCheckMonthWeekdayOffset,
  normalizeCheckDate,
  parseCheckAmountLabel,
} from './checkCashflow';
import type { CheckScheduleItem } from '../types';

const check = (overrides: Partial<CheckScheduleItem> = {}): CheckScheduleItem => ({
  id: 'c1', title: 'چک آزمایشی', ref: 'CHK-1', amountLabel: '85.0M',
  tone: 'primary', settled: false, dueDateJalali: '۱۴۰۵/۰۱/۰۲', ...overrides,
});

test('normalizes Persian dates and validates actual Jalali month boundaries', () => {
  assert.equal(normalizeCheckDate('۱۴۰۵/۰۱/۰۲'), '1405/01/02');
  assert.equal(normalizeCheckDate('1405-07-31'), null);
  assert.equal(normalizeCheckDate('1404/12/30'), null);
  assert.equal(normalizeCheckDate('1405/12/30'), null);
  assert.equal(normalizeCheckDate('1405/13/01'), null);
  assert.equal(getCheckMonthLength(1405, 12), 29);
  assert.equal(getCheckMonthLength(1403, 12), 30);
  assert.equal(getCheckMonthLength(1404, 12), 29);
});

test('parses million amount labels and rejects malformed values', () => {
  assert.equal(parseCheckAmountLabel('+148.5M'), 148_500_000);
  assert.equal(parseCheckAmountLabel('۳۲M'), 32_000_000);
  assert.equal(parseCheckAmountLabel('125000'), 125000);
  assert.equal(parseCheckAmountLabel('نامشخص'), null);
});

test('aggregates open receivable and payable checks by day, excluding settled and invalid records', () => {
  const grouped = aggregateCheckCashflow([
    check({ id: 'out', amountLabel: '85.0M' }),
    check({ id: 'in', amountLabel: '+148.5M' }),
    check({ id: 'settled', settled: true, amountLabel: '+20M' }),
    check({ id: 'wrong-month', dueDateJalali: '1405/02/02' }),
    check({ id: 'invalid', dueDateJalali: '1405/01/32' }),
    check({ id: 'bad-amount', amountLabel: '—' }),
  ], 1405, 1);
  assert.equal(grouped[2].checks.length, 2);
  assert.equal(grouped[2].receivable, 148_500_000);
  assert.equal(grouped[2].payable, 85_000_000);
  assert.equal(grouped[2].net, 63_500_000);
  assert.deepEqual(Object.keys(grouped), ['2']);
});

test('calculates Saturday-first calendar offset from the Jalali anchor date', () => {
  assert.equal(getCheckMonthWeekdayOffset(1403, 1), 4);
  assert.ok(getCheckMonthWeekdayOffset(1405, 1) >= 0);
  assert.ok(getCheckMonthWeekdayOffset(1405, 1) <= 6);
});
