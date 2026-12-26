import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_CHEQUES, INITIAL_INVENTORY, INITIAL_INVOICES, INITIAL_JOURNAL_ENTRIES } from '../domain/accountingData';
import {
  calculateIranPayrollItem,
  detectDuplicateJournal,
  INITIAL_PARTIES,
  parseBankSmsText,
  parseBatchChequesText,
  parseBulkCsvProducts,
  parseVoiceAccountingCommand,
  runEnterpriseAuditChecks,
  runLocalCopilotQuery,
} from '../services/enterpriseEngines';

test('parseBankSmsText extracts Persian deposit and withdrawal SMS in IRR and Toman', () => {
  const sms1 = 'بانک ملت: واریز مبلغ ۴۵,۰۰۰,۰۰۰ ریال به حساب ۲۴۸۹ شماره پیگیری 8842109 مورخ ۱۴۰۴/۰۹/۲۸';
  const res1 = parseBankSmsText(sms1);
  assert.ok(res1);
  assert.equal(res1.amountIrr, 45_000_000);
  assert.equal(res1.kind, 'واریز');
  assert.equal(res1.bankName, 'بانک ملت');
  assert.equal(res1.refCode, '8842109');

  const sms2 = 'بانک سامان برداشت 2500000 تومان بابت خرید پایانه';
  const res2 = parseBankSmsText(sms2);
  assert.ok(res2);
  assert.equal(res2.amountIrr, 25_000_000);
  assert.equal(res2.kind, 'برداشت');
  assert.equal(res2.bankName, 'بانک سامان');

  assert.equal(parseBankSmsText('متن نامعتبر بدون مبلغ'), null);
});

test('parseBulkCsvProducts imports multiline CSV and skips header row', () => {
  const csv = [
    'sku,name,category,warehouse,qty,unit,fifoCost,wholesale,lot,shelf,origin,denier',
    'YRN-901,نخ اسپندکس ۷۰ دنیه,نخ و الیاف,انبار مرکزی FIFO,500,کیلوگرم,310000,380000,LOT-88,B-12,کره جنوبی,70D',
    'YRN-902,نخ ملانژ پنبه,نخ و الیاف,انبار مرکزی FIFO,250,کیلوگرم,220000,275000,LOT-89,C-04,ایران,30/1',
  ].join('\n');

  const items = parseBulkCsvProducts(csv);
  assert.equal(items.length, 2);
  assert.equal(items[0].sku, 'YRN-901');
  assert.equal(items[0].qtyOnHand, 500);
  assert.equal(items[0].totalValue, 155_000_000);
  assert.equal(items[0].originCountry, 'کره جنوبی');
  assert.equal(items[1].denier, '30/1');
});

test('parseBatchChequesText parses batch cheques with Sayadi ID and type', () => {
  const raw = [
    'CHK-77101,1404882910044112,شرکت نگین بافت,بانک تجارت,1404/10/20,75000000,دریافتنی',
    'CHK-77102,فولاد گستر سپاهان,بانک ملت,1404/11/05,40000000,پرداختنی',
  ].join('\n');

  const cheques = parseBatchChequesText(raw);
  assert.equal(cheques.length, 2);
  assert.equal(cheques[0].sayadiId, '1404882910044112');
  assert.equal(cheques[0].type, 'دریافتنی');
  assert.equal(cheques[0].amount, 75_000_000);
  assert.equal(cheques[1].type, 'پرداختنی');
});

test('detectDuplicateJournal catches matching same-day account and amount voucher', () => {
  const first = INITIAL_JOURNAL_ENTRIES[0];
  const dup = detectDuplicateJournal(
    {
      accountCode: first.accountCode,
      debit: first.debit,
      credit: first.credit,
      date: first.date,
    },
    INITIAL_JOURNAL_ENTRIES
  );
  assert.ok(dup);
  assert.equal(dup.id, first.id);

  const unique = detectDuplicateJournal(
    {
      accountCode: first.accountCode,
      debit: 987_654_321,
      credit: 0,
      date: first.date,
    },
    INITIAL_JOURNAL_ENTRIES
  );
  assert.equal(unique, null);
});

test('parseVoiceAccountingCommand parses Persian invoice dictation in Toman', () => {
  const draft = parseVoiceAccountingCommand(
    'فروش 10 کارتن نخ پلی‌استر به مجتمع صنعتی کاوه فی 240 هزار تومان',
    INITIAL_PARTIES,
    INITIAL_INVENTORY
  );
  assert.ok(draft);
  assert.equal(draft.kind, 'invoice');
  assert.equal(draft.cartons, 10);
  assert.equal(draft.unitPriceIrr, 2_400_000);
});

test('calculateIranPayrollItem, runEnterpriseAuditChecks & runLocalCopilotQuery execute deterministically', () => {
  const pay = calculateIranPayrollItem({
    id: 'e1',
    personnelCode: 'P-1',
    fullName: 'تست',
    nationalId: '0011223344',
    department: 'مالی',
    roleTitle: 'حسابدار',
    baseMonthlySalaryIrr: 260_000_000,
    housingAllowanceIrr: 22_000_000,
    groceryBonusIrr: 18_000_000,
    childrenCount: 1,
    active: true,
  });
  assert.equal(pay.grossPayIrr, 310_300_000);
  assert.ok(pay.incomeTaxIrr > 0);
  assert.ok(pay.netPayIrr < pay.grossPayIrr);

  const checks = runEnterpriseAuditChecks({
    journals: INITIAL_JOURNAL_ENTRIES,
    invoices: INITIAL_INVOICES,
    inventory: INITIAL_INVENTORY,
    cheques: INITIAL_CHEQUES,
    parties: INITIAL_PARTIES,
  });
  assert.equal(checks.length, 8);

  const aiReply = runLocalCopilotQuery({
    query: 'چک آپ جامع',
    journals: INITIAL_JOURNAL_ENTRIES,
    invoices: INITIAL_INVOICES,
    inventory: INITIAL_INVENTORY,
    cheques: INITIAL_CHEQUES,
    parties: INITIAL_PARTIES,
    currencyUnit: 'IRR',
  });
  assert.ok(aiReply.reply.includes('اسناد حسابداری'));
});
