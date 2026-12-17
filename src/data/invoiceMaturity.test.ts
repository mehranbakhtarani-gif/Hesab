import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyInvoiceMaturity, diffJalaliDays, summarizeInvoiceMaturity, summarizeOpenInvoiceBalances } from './invoiceMaturity';
import type { InvoiceItem } from '../types';

const invoice = (overrides: Partial<InvoiceItem> = {}): InvoiceItem => ({
  id: 'i1', counterparty: 'طرف حساب', docNumber: '1001', dueDate: '۱۴۰۵/۰۱/۱۰',
  amount: 100, type: 'ar', status: 'current', statusLabel: 'باز', ...overrides,
});

test('computes Jalali day differences across month and year boundaries', () => {
  assert.equal(diffJalaliDays('1405/01/01', '1404/12/29'), 1);
  assert.equal(diffJalaliDays('۱۴۰۵/۰۱/۰۱', '۱۴۰۵/۰۱/۰۱'), 0);
  assert.equal(diffJalaliDays('1404/12/28', '1405/01/01'), -2);
});

test('classifies overdue, today, week, month and later open invoices', () => {
  assert.equal(classifyInvoiceMaturity(invoice({ dueDate: '1405/01/01' }), '1405/01/02'), 'overdue');
  assert.equal(classifyInvoiceMaturity(invoice({ dueDate: '1405/01/02' }), '1405/01/02'), 'today');
  assert.equal(classifyInvoiceMaturity(invoice({ dueDate: '1405/01/09' }), '1405/01/02'), 'week');
  assert.equal(classifyInvoiceMaturity(invoice({ dueDate: '1405/01/20' }), '1405/01/02'), 'month');
  assert.equal(classifyInvoiceMaturity(invoice({ dueDate: '1405/03/01' }), '1405/01/02'), 'later');
});

test('excludes settled invoices and invalid dates, and separates receivable/payable totals', () => {
  const summary = summarizeInvoiceMaturity([
    invoice({ amount: 120 }),
    invoice({ id: 'ap', type: 'ap', amount: 80 }),
    invoice({ id: 'settled', status: 'settled' }),
    invoice({ id: 'invalid', dueDate: '1405/12/30' }),
  ], '1405/01/03');
  assert.deepEqual(summary.week, { count: 2, receivable: 120, payable: 80 });
  assert.equal(summary.later.count, 0);
});

test('summarizes open receivable and payable balances without seeded base amounts', () => {
  assert.deepEqual(summarizeOpenInvoiceBalances([
    invoice({ id: 'ar-open', amount: 125 }),
    invoice({ id: 'ap-open', type: 'ap', amount: 75 }),
    invoice({ id: 'settled', status: 'settled', amount: 900 }),
    invoice({ id: 'invalid', amount: Number.NaN }),
    invoice({ id: 'negative', amount: -5 }),
  ]), { receivable: 125, payable: 75 });
});
