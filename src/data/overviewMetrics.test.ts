import test from 'node:test';
import assert from 'node:assert/strict';
import { computeOverviewMetrics, computeTopAccountBalances } from './overviewMetrics';
import type { FifoBatch, InvoiceItem, JournalEntry } from '../types';

const journals: JournalEntry[] = [
  { id: 'J-1', date: '۱۴۰۵/۰۱/۰۱', description: 'posted', debit: 1000, credit: 1000, status: 'posted', lines: [
    { accountCode: '10101', accountTitle: 'صندوق', amount: '۱٬۰۰۰', side: 'BD' },
    { accountCode: '10101', accountTitle: 'صندوق', amount: '250', side: 'BS' },
    { accountCode: '30201', accountTitle: 'پرداختنی', amount: '750', side: 'BS' },
  ] },
  { id: 'J-2', date: '۱۴۰۵/۰۱/۰۲', description: 'draft', debit: 500, credit: 500, status: 'draft', lines: [
    { accountCode: '99999', accountTitle: 'پیش‌نویس', amount: '9000', side: 'BD' },
  ] },
  { id: 'J-3', date: '۱۴۰۵/۰۱/۰۳', description: 'posted', debit: 2500, credit: 2500, status: 'posted', lines: [
    { accountCode: '10101', accountTitle: 'صندوق', amount: '500', side: 'BD' },
    { accountCode: '30201', accountTitle: 'پرداختنی', amount: '500', side: 'BD' },
  ] },
];
const invoices: InvoiceItem[] = [
  { id: 'I-1', counterparty: 'A', docNumber: '1', dueDate: '۱۴۰۵/۰۱/۰۱', amount: 700, type: 'ar', status: 'current', statusLabel: 'جاری' },
  { id: 'I-2', counterparty: 'B', docNumber: '2', dueDate: '۱۴۰۵/۰۱/۰۲', amount: 300, type: 'ap', status: 'due_soon', statusLabel: 'سررسید' },
  { id: 'I-3', counterparty: 'C', docNumber: '3', dueDate: '۱۴۰۵/۰۱/۰۳', amount: 900, type: 'ar', status: 'settled', statusLabel: 'تسویه' },
];
const batches: FifoBatch[] = [
  { id: 'B-1', sku: 'A', name: 'Raw', category: 'raw', receivedDate: '۱۴۰۵/۰۱/۰۱', qtyRemaining: 4, unitCost: 25, zone: 'A', status: 'available' },
  { id: 'B-2', sku: 'B', name: 'Customs', category: 'customs', receivedDate: '۱۴۰۵/۰۱/۰۲', qtyRemaining: 2, unitCost: 50, zone: 'C', status: 'in_customs' },
];

test('overview metrics derive only from supplied accounting records', () => {
  assert.deepEqual(computeOverviewMetrics(journals, invoices, batches), {
    totalJournals: 3, postedJournals: 2, pendingDrafts: 1,
    totalDebit: 3500, totalCredit: 3500, isTrialBalanced: true,
    invoiceCount: 3, openInvoiceCount: 2, openReceivables: 700, openPayables: 300,
    inventoryValue: 200, customsBatchCount: 1,
  });
});

test('overview metrics detect an unbalanced trial balance', () => {
  const unbalanced = [{ ...journals[0], credit: 900 }];
  assert.equal(computeOverviewMetrics(unbalanced, [], []).isTrialBalanced, false);
});

test('top account balances derive from posted journal lines and normalize Persian amounts', () => {
  assert.deepEqual(computeTopAccountBalances(journals), [
    { code: '10101', title: 'صندوق', debit: 1500, credit: 250, balance: 1250 },
    { code: '30201', title: 'پرداختنی', debit: 500, credit: 750, balance: -250 },
  ]);
});

test('top account balances reject invalid limits and return empty for no posted lines', () => {
  assert.throws(() => computeTopAccountBalances(journals, 0));
  assert.deepEqual(computeTopAccountBalances([], 3), []);
});
