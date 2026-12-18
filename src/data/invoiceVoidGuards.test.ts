import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getBulkInvoiceVoidBlockReason,
  getSingleInvoiceVoidBlockReason,
  type InvoiceVoidCandidate,
} from './invoiceVoidGuards';

const locked = (date: string) => date.startsWith('1404/');
const today = '1405/09/28';

function invoice(overrides: Partial<InvoiceVoidCandidate> = {}): InvoiceVoidCandidate {
  return {
    id: 'invoice-1',
    status: 'در انتظار تایید',
    date: '1405/09/01',
    stockPosted: false,
    ...overrides,
  };
}

test('single invoice void is blocked when inventory or FIFO has already been posted', () => {
  assert.equal(getSingleInvoiceVoidBlockReason(invoice({ stockPosted: true }), locked, today), 'stock-posted');
});

test('single invoice void is blocked for a locked invoice year or locked current year', () => {
  assert.equal(getSingleInvoiceVoidBlockReason(invoice({ date: '1404/12/29' }), locked, today), 'locked-period');
  assert.equal(
    getSingleInvoiceVoidBlockReason(invoice(), (date) => date === today, today),
    'locked-period',
  );
});

test('single invoice void is allowed only when stock and fiscal-period guards pass', () => {
  assert.equal(getSingleInvoiceVoidBlockReason(invoice(), locked, today), null);
});

test('bulk void fails closed if any pending invoice has posted stock, without allowing partial selection', () => {
  const targets = [
    invoice({ id: 'sale-1' }),
    invoice({ id: 'purchase-2', stockPosted: true }),
  ];
  assert.equal(getBulkInvoiceVoidBlockReason(targets, locked, today), 'stock-posted');
});

test('bulk void fails closed if any pending invoice belongs to a locked fiscal year', () => {
  const targets = [
    invoice({ id: 'sale-1' }),
    invoice({ id: 'sale-2', date: '1404/06/01' }),
  ];
  assert.equal(getBulkInvoiceVoidBlockReason(targets, locked, today), 'locked-period');
});

test('bulk void ignores already-voided records but still blocks a locked current period', () => {
  const alreadyVoided = invoice({ status: 'ابطال‌شده', date: '1404/01/01', stockPosted: true });
  assert.equal(getBulkInvoiceVoidBlockReason([alreadyVoided], locked, today), null);
  assert.equal(
    getBulkInvoiceVoidBlockReason([alreadyVoided], (date) => date === today, today),
    'locked-period',
  );
});

test('bulk void passes when every pending invoice is stock-unposted and in an open fiscal year', () => {
  assert.equal(
    getBulkInvoiceVoidBlockReason([invoice({ id: 'a' }), invoice({ id: 'b' })], locked, today),
    null,
  );
});
