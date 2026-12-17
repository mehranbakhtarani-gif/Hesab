import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateInvoiceDueDates } from './invoiceDueHeatmap';
import type { InvoiceItem } from '../types';

const invoice = (overrides: Partial<InvoiceItem> = {}): InvoiceItem => ({
  id: 'i1', counterparty: 'مشتری الف', docNumber: '1001',
  dueDate: '۱۴۰۵/۰۱/۰۲', amount: 125000, type: 'ar',
  status: 'current', statusLabel: 'باز', ...overrides,
});

test('groups open receivables by normalized Jalali due date', () => {
  const result = aggregateInvoiceDueDates([
    invoice(),
    invoice({id:'i2', amount:75000, dueDate:'1405-01-02'}),
    invoice({id:'i3', dueDate:'1405/01/03'}),
  ], '1405', 'receivable');
  assert.equal(result['1405/01/02'].count, 2);
  assert.equal(result['1405/01/02'].amount, 200000);
  assert.equal(result['1405/01/03'].count, 1);
});

test('filters settled invoices, wrong direction, wrong year and invalid dates', () => {
  const result = aggregateInvoiceDueDates([
    invoice({id:'settled', status:'settled'}),
    invoice({id:'payable', type:'ap'}),
    invoice({id:'old', dueDate:'1404/12/29'}),
    invoice({id:'bad', dueDate:'1405/13/01'}),
    invoice({id:'bad-day', dueDate:'1405/07/31'}),
  ], '1405', 'receivable');
  assert.deepEqual(Object.keys(result), []);
  const payables = aggregateInvoiceDueDates([invoice({id:'payable', type:'ap'})], '1405', 'payable');
  assert.equal(payables['1405/01/02'].amount, 125000);
});
