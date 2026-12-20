import React, { useState } from 'react';
import { computeFiscalYearClosing } from '../data/accountingCore';
import {
  formatMoney,
  getTodayShamsi,
  numberToPersianWords,
  toPersianDigits,
} from '../data/accountingData';
import {
  BankLoanRecord,
  BomFormulaRecord,
  CompanySettings,
  CurrencyUnit,
  DyeLotRecord,
  InstallmentPlanRecord,
  InventoryItem,
  InvoiceAccentColor,
  InvoiceFontFamily,
  InvoicePaperSize,
  InvoicePrintSettings,
  JournalEntry,
  PettyCashFund,
  RecurringVoucherRule,
  WarehouseSlipRecord,
} from '../types';

interface OperationsWorkspacesProps {
  mode: 'finance-ops' | 'warehouse-crm' | 'studio';
  currencyUnit: CurrencyUnit;
  company: CompanySettings;
  journals?: JournalEntry[];
  invoiceSettings: InvoicePrintSettings;
  onUpdateInvoiceSettings: (next: InvoicePrintSettings) => void;
  pettyCash: PettyCashFund[];
  onAddPettyCash: (fund: PettyCashFund) => void;
  onReplenishOrSpendPettyCash: (id: string, deltaIrr: number, reason: string) => void;
  recurringVouchers: RecurringVoucherRule[];
  onAddRecurringVoucher: (rule: RecurringVoucherRule) => void;
  onToggleRecurringActive: (id: string) => void;
  onExecuteRecurringVoucher: (rule: RecurringVoucherRule) => void;
  bankLoans: BankLoanRecord[];
  onAddBankLoan: (loan: BankLoanRecord) => void;
  onPayLoanInstallment: (id: string) => void;
  onCloseFiscalYear: (nextFiscalYear: string) => void;
  dyeLots: DyeLotRecord[];
  onAddDyeLot: (lot: DyeLotRecord) => void;
  onCycleDyeLotStatus: (id: string, status: DyeLotRecord['qualityStatus']) => void;
  onPostDyeLotRework?: (id: string, reworkCostIrr: number) => void;
  warehouseSlips: WarehouseSlipRecord[];
  onAddWarehouseSlip: (slip: WarehouseSlipRecord) => Promise<boolean>;
  onToggleSlipStatus: (id: string) => void;
  bomFormulas: BomFormulaRecord[];
  onAddBomFormula: (bom: BomFormulaRecord) => Promise<boolean>;
  inventory?: InventoryItem[];
  onExecuteBomProduction?: (payload: {
    formula: BomFormulaRecord;
    batches: number;
    targetWarehouse: string;
  }) => Promise<boolean>;
  installments: InstallmentPlanRecord[];
  onAddInstallmentPlan: (plan: InstallmentPlanRecord) => void;
  onCollectInstallment: (id: string) => void;
  onPrintSampleInvoice: () => void;
  onNotify: (msg: string) => void;
}

const ACCENT_HEX_MAP: Record<InvoiceAccentColor, string> = {
  rose: '#B50C08',
  teal: '#0F766E',
  navy: '#1E3A8A',
  emerald: '#047857',
  slate: '#334155',
};

export const OperationsWorkspaces: React.FC<OperationsWorkspacesProps> = ({
  mode,
  currencyUnit,
  company,
  journals = [],
  invoiceSettings,
  onUpdateInvoiceSettings,
  pettyCash,
  onAddPettyCash,
  onReplenishOrSpendPettyCash,
  recurringVouchers,
  onAddRecurringVoucher,
  onToggleRecurringActive,
  onExecuteRecurringVoucher,
  bankLoans,
  onAddBankLoan,
  onPayLoanInstallment,
  onCloseFiscalYear,
  dyeLots,
  onAddDyeLot,
  onCycleDyeLotStatus,
  onPostDyeLotRework,
  warehouseSlips,
  onAddWarehouseSlip,
  onToggleSlipStatus,
  bomFormulas,
  onAddBomFormula,
  inventory = [],
  onExecuteBomProduction,
  installments,
  onAddInstallmentPlan,
  onCollectInstallment,
  onPrintSampleInvoice,
  onNotify,
}) => {
  // Finance-Ops states
  const [finTab, setFinTab] = useState<'petty' | 'recurring' | 'loans' | 'fiscal'>('petty');
  const [newPcTitle, setNewPcTitle] = useState('');
  const [newPcCustodian, setNewPcCustodian] = useState('');
  const [newPcCeiling, setNewPcCeiling] = useState('50000000');
  const [pcActionId, setPcActionId] = useState(pettyCash[0]?.id ?? '');
  const [pcActionAmt, setPcActionAmt] = useState('5000000');
  const [pcActionNote, setPcActionNote] = useState('هزینه پیک و ایاب‌وذهاب');

  const [recTitle, setRecTitle] = useState('');
  const [recDay, setRecDay] = useState('1');
  const [recAmt, setRecAmt] = useState('25000000');

  const [loanBank, setLoanBank] = useState('');
  const [loanContract, setLoanContract] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('500000000');
  const [loanRate, setLoanRate] = useState('21');
  const [loanCount, setLoanCount] = useState('24');
  const [nextFiscalYear, setNextFiscalYear] = useState('۱۴۰۵');

  // Warehouse-CRM states
  const [whTab, setWhTab] = useState<'lots' | 'slips' | 'bom' | 'installments'>('lots');
  const [bomRunBatches, setBomRunBatches] = useState<Record<string, string>>({});
  const [bomRunWarehouse, setBomRunWarehouse] = useState('انبار مرکزی تهران');
  const [lotCode, setLotCode] = useState('');
  const [lotShade, setLotShade] = useState('');
  const [lotHex, setLotHex] = useState('#0F766E');
  const [lotProduct, setLotProduct] = useState('نخ پلی‌استر DTY 150/48');
  const [lotWeight, setLotWeight] = useState('450');
  const [dyeReworkCostMap, setDyeReworkCostMap] = useState<Record<string, string>>({});

  const [slipParty, setSlipParty] = useState('');
  const [slipType, setSlipType] = useState<WarehouseSlipRecord['slipType']>('حواله خروج');
  const [slipWeight, setSlipWeight] = useState('250');
  const [slipDriver, setSlipDriver] = useState('');
  const [slipSku, setSlipSku] = useState('');
  const [returnOfSlipId, setReturnOfSlipId] = useState('');

  const [bomName, setBomName] = useState('');
  const [bomBatchKg, setBomBatchKg] = useState('100');
  const [bomWastePct, setBomWastePct] = useState('3');
  const [bomCompName, setBomCompName] = useState('نخ خام پلی‌استر');
  const [bomCompQty, setBomCompQty] = useState('97');

  const [instCustomer, setInstCustomer] = useState('');
  const [instTotal, setInstTotal] = useState('360000000');
  const [instDown, setInstDown] = useState('120000000');
  const [instMonths, setInstMonths] = useState('6');
  const [printSlip, setPrintSlip] = useState<WarehouseSlipRecord | null>(null);
  const [printInstallment, setPrintInstallment] = useState<InstallmentPlanRecord | null>(null);

  if (mode === 'finance-ops') {
    return (
      <section className="flex flex-col gap-4" aria-label="عملیات مالی پیشرفته و خزانه">
        <div className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">
              عملیات مالی، تنخواه‌گردان، اسناد تکرارشونده و تسهیلات
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              مدیریت متمرکز تنخواه، زمان‌بندی اسناد ماهانه، اقساط وام‌های بانکی و عملیات پایان سال مالی
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11.5px]">
            {[
              { id: 'petty' as const, label: 'تنخواه‌گردان', icon: 'payments' },
              { id: 'recurring' as const, label: 'اسناد تکرارشونده', icon: 'autorenew' },
              { id: 'loans' as const, label: 'وام‌ها و تسهیلات', icon: 'account_balance' },
              { id: 'fiscal' as const, label: 'بستن سال مالی', icon: 'event_repeat' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFinTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-semibold cursor-pointer ${
                  finTab === t.id
                    ? 'bg-light-primary text-white'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {finTab === 'petty' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-3">
              <div className="font-title text-[14px] font-bold">صندوق‌های تنخواه‌گردان فعال</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pettyCash.map((pc) => {
                  const pct = pc.ceilingIrr > 0 ? Math.min(100, Math.round((pc.balanceIrr / pc.ceilingIrr) * 100)) : 0;
                  return (
                    <div
                      key={pc.id}
                      className="p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-[13px]">{pc.title}</div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            مسئول: {pc.custodianName} · معین {pc.accountCode}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-light-primary/10 text-light-primary font-bold text-[10.5px]">
                          {toPersianDigits(pct)}٪ مانده
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container-low overflow-hidden">
                        <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex flex-wrap justify-between gap-1 text-[11px] tabular-nums sensitive-money">
                        <span>مانده: <strong>{formatMoney(pc.balanceIrr, currencyUnit)}</strong></span>
                        <span>سقف: {formatMoney(pc.ceilingIrr, currencyUnit)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 border border-light-outline-variant flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 flex-1 min-w-[160px]">
                  <span className="font-semibold">انتخاب تنخواه</span>
                  <select
                    value={pcActionId || pettyCash[0]?.id || ''}
                    onChange={(e) => setPcActionId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  >
                    {pettyCash.map((pc) => (
                      <option key={pc.id} value={pc.id}>{pc.title}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 w-full sm:w-36">
                  <span className="font-semibold">مبلغ (ریال)</span>
                  <input
                    type="number"
                    value={pcActionAmt}
                    onChange={(e) => setPcActionAmt(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                </label>
                <label className="flex flex-col gap-1 flex-1 min-w-[160px]">
                  <span className="font-semibold">بابت</span>
                  <input
                    type="text"
                    value={pcActionNote}
                    onChange={(e) => setPcActionNote(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const amt = Number(pcActionAmt);
                    const id = pcActionId || pettyCash[0]?.id;
                    if (!id || !amt || amt <= 0) return;
                    onReplenishOrSpendPettyCash(id, -amt, pcActionNote);
                  }}
                  className="flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                >
                  ثبت هزینه (- سند)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const amt = Number(pcActionAmt);
                    const id = pcActionId || pettyCash[0]?.id;
                    if (!id || !amt || amt <= 0) return;
                    onReplenishOrSpendPettyCash(id, amt, `شارژ مجدد: ${pcActionNote}`);
                  }}
                  className="flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                >
                  شارژ تنخواه (+ سند)
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPcTitle.trim() || !newPcCustodian.trim()) return;
                const ceil = Math.max(1_000_000, Number(newPcCeiling) || 50_000_000);
                onAddPettyCash({
                  id: `pc-${Date.now()}`,
                  title: newPcTitle.trim(),
                  custodianName: newPcCustodian.trim(),
                  accountCode: `1010${pettyCash.length + 2}`,
                  ceilingIrr: ceil,
                  balanceIrr: ceil,
                  lastReplenished: getTodayShamsi(),
                });
                setNewPcTitle('');
                setNewPcCustodian('');
              }}
              className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="font-title text-[14px] font-bold">+ تعریف تنخواه‌گردان جدید</div>
              <input
                type="text"
                value={newPcTitle}
                onChange={(e) => setNewPcTitle(e.target.value)}
                placeholder="عنوان صندوق تنخواه..."
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <input
                type="text"
                value={newPcCustodian}
                onChange={(e) => setNewPcCustodian(e.target.value)}
                placeholder="نام تنخواه‌دار مسئول..."
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <input
                type="number"
                value={newPcCeiling}
                onChange={(e) => setNewPcCeiling(e.target.value)}
                placeholder="سقف تنخواه (ریال)"
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
              <button type="submit" className="py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                ایجاد صندوق تنخواه
              </button>
            </form>
          </div>
        )}

        {finTab === 'recurring' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">قوانین اسناد تکرارشونده ماهانه</div>
              {recurringVouchers.map((rv) => (
                <div
                  key={rv.id}
                  className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold">{rv.title}</div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      روز {toPersianDigits(rv.dayOfMonth)} هر ماه · معین {rv.accountCode} ({rv.accountName}) · مرکز هزینه: {rv.costCenter}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums sensitive-money">{formatMoney(rv.amountIrr, currencyUnit)}</span>
                    <button
                      type="button"
                      onClick={() => onToggleRecurringActive(rv.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        rv.active ? 'bg-success-container text-on-success-container' : 'bg-light-surface-container'
                      }`}
                    >
                      {rv.active ? 'فعال' : 'متوقف'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onExecuteRecurringVoucher(rv)}
                      className="px-2.5 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer"
                    >
                      اجرای فوری و ثبت سند
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!recTitle.trim()) return;
                onAddRecurringVoucher({
                  id: `rec-${Date.now()}`,
                  title: recTitle.trim(),
                  dayOfMonth: Math.min(30, Math.max(1, Number(recDay) || 1)),
                  accountCode: '70201',
                  accountName: 'هزینه‌های عمومی و اداری',
                  amountIrr: Math.max(100_000, Number(recAmt) || 10_000_000),
                  costCenter: 'ستاد مرکزی',
                  active: true,
                });
                setRecTitle('');
              }}
              className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="font-title text-[14px] font-bold">+ تعریف سند دوره‌ای جدید</div>
              <input
                type="text"
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder="عنوان سند ماهانه (مثلاً بیمه مسئولیت)..."
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
              <input
                type="number"
                min={1}
                max={30}
                value={recDay}
                onChange={(e) => setRecDay(e.target.value)}
                placeholder="روز اجرا در ماه"
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
              <input
                type="number"
                value={recAmt}
                onChange={(e) => setRecAmt(e.target.value)}
                placeholder="مبلغ هر دوره (ریال)"
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
              <button type="submit" className="py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                ذخیره زمان‌بند سند
              </button>
            </form>
          </div>
        )}

        {finTab === 'loans' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">تسهیلات و وام‌های بانکی</div>
              {bankLoans.map((ln) => {
                const progress = ln.totalInstallments > 0 ? Math.round((ln.paidInstallments / ln.totalInstallments) * 100) : 0;
                return (
                  <div key={ln.id} className="p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant space-y-2">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <div>
                        <div className="font-bold">{ln.bankName} — قرارداد {ln.contractNumber}</div>
                        <div className="text-[11px] text-light-on-surface-variant">
                          اصل وام: {formatMoney(ln.principalIrr, currencyUnit)} · سود {toPersianDigits(ln.interestRatePct)}٪ · سررسید بعدی: {ln.nextDueDate}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={ln.paidInstallments >= ln.totalInstallments}
                        onClick={() => onPayLoanInstallment(ln.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-40 cursor-pointer"
                      >
                        پرداخت قسط ({formatMoney(ln.monthlyInstallmentIrr, currencyUnit)})
                      </button>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <div className="flex-1 h-2 rounded-full bg-light-surface-container overflow-hidden">
                        <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${progress}%` }} />
                      </div>
                      <span>
                        {toPersianDigits(ln.paidInstallments)} از {toPersianDigits(ln.totalInstallments)} قسط
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!loanBank.trim()) return;
                const principal = Math.max(10_000_000, Number(loanPrincipal) || 500_000_000);
                const count = Math.max(1, Number(loanCount) || 24);
                const rate = Math.max(0, Number(loanRate) || 18);
                const installment = Math.round((principal * (1 + rate / 100)) / count);
                onAddBankLoan({
                  id: `loan-${Date.now()}`,
                  bankName: loanBank.trim(),
                  contractNumber: loanContract.trim() || `LN-${String(Date.now()).slice(-4)}`,
                  principalIrr: principal,
                  interestRatePct: rate,
                  totalInstallments: count,
                  paidInstallments: 0,
                  monthlyInstallmentIrr: installment,
                  nextDueDate: getTodayShamsi(),
                });
                setLoanBank('');
                setLoanContract('');
              }}
              className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="font-title text-[14px] font-bold">+ ثبت تسهیلات بانکی جدید</div>
              <input type="text" value={loanBank} onChange={(e) => setLoanBank(e.target.value)} placeholder="نام بانک و شعبه..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={loanContract} onChange={(e) => setLoanContract(e.target.value)} placeholder="شماره قرارداد..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="number" value={loanPrincipal} onChange={(e) => setLoanPrincipal(e.target.value)} placeholder="اصل وام (ریال)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="number" value={loanRate} onChange={(e) => setLoanRate(e.target.value)} placeholder="نرخ سود ٪" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
                <input type="number" value={loanCount} onChange={(e) => setLoanCount(e.target.value)} placeholder="تعداد اقساط" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </div>
              <button type="submit" className="py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                ثبت قرارداد وام
              </button>
            </form>
          </div>
        )}

        {finTab === 'fiscal' && (
          <div className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-5 rounded-2xl space-y-3 text-[12px]">
            <div className="font-title text-[15px] font-bold">بستن حساب‌های موقت و انتقال واقعی به سال مالی جدید</div>
            <p className="text-light-on-surface-variant">
              سال مالی فعال فعلی: <strong>{toPersianDigits(company.fiscalYear)}</strong>. پیش از انتقال سال مالی، یک اسنپ‌شات خودکار ذخیره شده و تمام حساب‌های موقت درآمد (۶*) و هزینه (۷*) به حساب ۵۰۱۰۲ (سود و زیان انباشته) بسته شده و سند افتتاحیه ترازنامه (۱* تا ۵*) در سال جدید صادر می‌شود.
            </p>
            {(() => {
              const preview = computeFiscalYearClosing({
                journals,
                company,
                nextFiscalYear: nextFiscalYear.trim() || '۱۴۰۵',
                closingDocNumber: 'PREVIEW-CLOSE',
                openingDocNumber: 'PREVIEW-OPEN',
              });
              return (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                    <div className="text-[11px] text-light-on-surface-variant">جمع درآمدهای بستنی (۶*)</div>
                    <div className="font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 sensitive-money">
                      {formatMoney(preview.summary.totalRevenueIrr, currencyUnit)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                    <div className="text-[11px] text-light-on-surface-variant">جمع بهای تمام‌شده و هزینه (۷*)</div>
                    <div className="font-bold text-rose-700 dark:text-rose-300 mt-0.5 sensitive-money">
                      {formatMoney(preview.summary.totalExpenseIrr, currencyUnit)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                    <div className="text-[11px] text-light-on-surface-variant">سود/زیان انتقالی به ۵۰۱۰۲</div>
                    <div className="font-bold text-indigo-700 dark:text-indigo-300 mt-0.5 sensitive-money">
                      {formatMoney(preview.summary.netIncomeIrr, currencyUnit)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                    <div className="text-[11px] text-light-on-surface-variant">تعداد آرتیکل بستن و افتتاحیه</div>
                    <div className="font-bold mt-0.5">
                      {toPersianDigits(preview.summary.tempAccountsClosed)} موقت · {toPersianDigits(preview.summary.permanentAccountsCarried)} دائمی
                    </div>
                  </div>
                </div>
              );
            })()}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="flex items-center gap-2">
                <span className="font-semibold">سال مالی مقصد:</span>
                <input
                  type="text"
                  value={nextFiscalYear}
                  onChange={(e) => setNextFiscalYear(e.target.value)}
                  className="w-28 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <button
                type="button"
                onClick={() => onCloseFiscalYear(nextFiscalYear.trim() || '۱۴۰۵')}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold cursor-pointer"
              >
                صدور سند بستن موقت، اختتامیه و افتتاحیه سال جدید
              </button>
            </div>
          </div>
        )}
      </section>
    );
  }

  if (mode === 'warehouse-crm') {
    return (
      <section className="flex flex-col gap-4" aria-label="تولید، لات رنگ، حواله‌ها و اقساط">
        <div className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">
              مدیریت لات رنگرزی، حواله‌های انبار، فرمول ساخت (BOM) و فروش اقساطی
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              کنترل کیفیت شید رنگی، صدور برگه‌های خروج و امانی انبار، بهای تمام‌شده فرمول تولید و دفتر اقساط مشتریان
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11.5px]">
            {[
              { id: 'lots' as const, label: 'لات رنگرزی و QC', icon: 'palette' },
              { id: 'slips' as const, label: 'حواله و برگه امانی', icon: 'local_shipping' },
              { id: 'bom' as const, label: 'فرمول ساخت (BOM)', icon: 'precision_manufacturing' },
              { id: 'installments' as const, label: 'فروش اقساطی', icon: 'credit_score' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setWhTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-semibold cursor-pointer ${
                  whTab === t.id
                    ? 'bg-light-primary text-white'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {whTab === 'lots' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">لات‌های رنگرزی و شیدهای فعال</div>
              {dyeLots.map((dl) => (
                <div key={dl.id} className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-xl border border-black/15 shrink-0" style={{ backgroundColor: dl.shadeHex }} />
                    <div>
                      <div className="font-bold">
                        <span className="font-mono me-1.5">{dl.lotCode}</span>
                        {dl.shadeName}
                      </div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {dl.productName} · کارخانه: {dl.dyeHouse} · {toPersianDigits(dl.weightKg)} کیلوگرم ({toPersianDigits(dl.cartonCount)} کارتن)
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={dl.qualityStatus}
                      onChange={(e) => onCycleDyeLotStatus(dl.id, e.target.value as DyeLotRecord['qualityStatus'])}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold"
                    >
                      <option value="تایید QC">تایید QC</option>
                      <option value="در انتظار تست شید">در انتظار تست شید</option>
                      <option value="نیازمند تکرار رنگ">نیازمند تکرار رنگ</option>
                    </select>
                    {dl.qualityStatus === 'نیازمند تکرار رنگ' && onPostDyeLotRework && (
                      dl.wasteJournalDocNumber ? (
                        <span className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-mono font-semibold">
                          سند {dl.wasteJournalDocNumber}
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            value={dyeReworkCostMap[dl.id] ?? String(dl.weightKg * 35_000)}
                            onChange={(e) =>
                              setDyeReworkCostMap((prev) => ({ ...prev, [dl.id]: e.target.value }))
                            }
                            placeholder="هزینه تکرار (ریال)"
                            className="w-28 px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cost = Math.max(
                                1,
                                Number(dyeReworkCostMap[dl.id] ?? dl.weightKg * 35_000) || 0
                              );
                              onPostDyeLotRework(dl.id, cost);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            سند ضایعات رنگ
                          </button>
                        </div>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!lotCode.trim() || !lotShade.trim()) return;
                const w = Math.max(10, Number(lotWeight) || 200);
                onAddDyeLot({
                  id: `lot-${Date.now()}`,
                  lotCode: lotCode.trim(),
                  shadeName: lotShade.trim(),
                  shadeHex: lotHex,
                  productName: lotProduct,
                  dyeHouse: 'رنگرزی مرکزی',
                  weightKg: w,
                  cartonCount: Math.max(1, Math.round(w / 25)),
                  qualityStatus: 'در انتظار تست شید',
                });
                setLotCode('');
                setLotShade('');
              }}
              className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="font-title text-[14px] font-bold">+ ثبت لات رنگرزی جدید</div>
              <input type="text" value={lotCode} onChange={(e) => setLotCode(e.target.value)} placeholder="کد لات (مثلاً DL-404-925)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <div className="flex gap-2">
                <input type="text" value={lotShade} onChange={(e) => setLotShade(e.target.value)} placeholder="نام شید رنگی..." className="flex-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
                <input type="color" value={lotHex} onChange={(e) => setLotHex(e.target.value)} className="w-10 h-9 rounded-lg cursor-pointer" />
              </div>
              <input type="text" value={lotProduct} onChange={(e) => setLotProduct(e.target.value)} placeholder="نام نخ / کالا" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="number" value={lotWeight} onChange={(e) => setLotWeight(e.target.value)} placeholder="وزن کل (کیلوگرم)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <button type="submit" className="py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                ثبت لات و ارسال به QC
              </button>
            </form>
          </div>
        )}

        {whTab === 'slips' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">حواله‌های خروج و برگه‌های امانی انبار</div>
              {warehouseSlips.map((sl) => (
                <div key={sl.id} className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">
                      <span className="font-mono me-1.5">{sl.slipNumber}</span>
                      {sl.slipType} — {sl.partyName}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {sl.date} · {sl.warehouse} · {toPersianDigits(sl.totalWeightKg)} کیلوگرم · راننده: {sl.driverName}
                      {sl.linkedSku && (
                        <span className="ms-1.5 font-mono text-emerald-700 dark:text-emerald-300">
                          · FIFO: {sl.linkedSku}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPrintSlip(sl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">print</span>
                      چاپ حواله
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleSlipStatus(sl.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        sl.status === 'تحویل مشتری' ? 'bg-success-container text-on-success-container' : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {sl.status}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!slipParty.trim()) return;
                const matchedItem = inventory?.find((it) => it.sku === slipSku);
                const originalSlip = slipType === 'برگه مرجوعی'
                  ? warehouseSlips.find((candidate) => candidate.id === returnOfSlipId)
                  : undefined;
                const weightVal = Number(slipWeight);
                if (!Number.isFinite(weightVal) || weightVal <= 0) {
                  onNotify('مقدار حواله باید عددی معتبر و بیشتر از صفر باشد.');
                  return;
                }
                if (slipType === 'برگه مرجوعی' && !originalSlip) {
                  onNotify('برای مرجوعی باید حواله خروج اصلی را انتخاب کنید.');
                  return;
                }
                if (slipType === 'برگه مرجوعی') {
                  const priorReturned = warehouseSlips
                    .filter((candidate) => candidate.slipType === 'برگه مرجوعی' && candidate.returnOfSlipId === originalSlip?.id)
                    .flatMap((candidate) => candidate.fifoAllocations ?? [])
                    .reduce((sum, allocation) => sum + allocation.qty, 0);
                  const sourceQty = (originalSlip?.fifoAllocations ?? []).reduce((sum, allocation) => sum + allocation.qty, 0);
                  if (weightVal > sourceQty - priorReturned + 1e-8) {
                    onNotify(`مقدار مرجوعی از مانده قابل‌مرجوعی (${Math.max(0, sourceQty - priorReturned)}) بیشتر است.`);
                    return;
                  }
                }
                const committed = await onAddWarehouseSlip({
                  id: `slp-${Date.now()}`,
                  slipNumber: `SLP-1404-${301 + warehouseSlips.length}`,
                  date: getTodayShamsi(),
                  slipType,
                  partyName: slipParty.trim(),
                  warehouse: matchedItem?.warehouse ?? 'انبار مرکزی FIFO',
                  totalWeightKg: weightVal,
                  driverName: slipDriver.trim() || 'پیک حمل بار شرکت',
                  status: 'صادر شده',
                  linkedSku: slipType === 'برگه مرجوعی' ? originalSlip?.linkedSku : matchedItem?.sku,
                  linkedQty: slipType === 'برگه مرجوعی' ? weightVal : matchedItem ? weightVal : undefined,
                  unitCostIrr: slipType === 'برگه مرجوعی' ? originalSlip?.unitCostIrr : matchedItem?.fifoUnitCost,
                  returnOfSlipId: originalSlip?.id,
                });
                if (!committed) return;
                setSlipParty('');
                setSlipDriver('');
                setSlipSku('');
                setReturnOfSlipId('');
              }}
              className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="font-title text-[14px] font-bold">+ صدور حواله / برگه امانی</div>
              <select value={slipType} onChange={(e) => {
                const nextType = e.target.value as WarehouseSlipRecord['slipType'];
                setSlipType(nextType);
                if (nextType !== 'برگه مرجوعی') setReturnOfSlipId('');
              }} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <option value="حواله خروج">حواله خروج</option>
                <option value="برگه تحویل امانی">برگه تحویل امانی</option>
                <option value="برگه مرجوعی">برگه مرجوعی</option>
              </select>
              {slipType === 'برگه مرجوعی' && (
                <select
                  value={returnOfSlipId}
                  onChange={(e) => {
                    const selected = warehouseSlips.find((candidate) => candidate.id === e.target.value);
                    setReturnOfSlipId(e.target.value);
                    if (selected?.linkedSku) setSlipSku(selected.linkedSku);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                >
                  <option value="">انتخاب حواله خروج اصلی</option>
                  {warehouseSlips.filter((candidate) => {
                    if (candidate.slipType !== 'حواله خروج' || !candidate.linkedSku ||
                        !candidate.fifoDeducted || !Array.isArray(candidate.fifoAllocations) || !candidate.fifoAllocations.length ||
                        !candidate.fifoAllocations.every((allocation) => Boolean(allocation) &&
                          typeof allocation.layerId === 'string' && allocation.layerId.trim().length > 0 &&
                          typeof allocation.warehouse === 'string' && allocation.warehouse.trim().length > 0 &&
                          Number.isFinite(allocation.qty) && allocation.qty > 0 &&
                          Number.isFinite(allocation.unitCost) && allocation.unitCost >= 0)) return false;
                    const linkedReturns = warehouseSlips.filter((entry) =>
                      entry.slipType === 'برگه مرجوعی' && entry.returnOfSlipId === candidate.id
                    );
                    if (linkedReturns.some((entry) => !Array.isArray(entry.fifoAllocations) ||
                      !entry.fifoAllocations.every((allocation) => Boolean(allocation) &&
                        typeof allocation.layerId === 'string' && Number.isFinite(allocation.qty) && allocation.qty > 0 &&
                        Number.isFinite(allocation.unitCost) && allocation.unitCost >= 0 &&
                        typeof allocation.warehouse === 'string'))) return false;
                    const returned = linkedReturns
                      .flatMap((entry) => entry.fifoAllocations ?? [])
                      .reduce((sum, allocation) => sum + allocation.qty, 0);
                    const issued = candidate.fifoAllocations.reduce((sum, allocation) => sum + allocation.qty, 0);
                    return issued - returned > 1e-8;
                  }).map((candidate) => {
                    const returned = warehouseSlips
                      .filter((entry) => entry.slipType === 'برگه مرجوعی' && entry.returnOfSlipId === candidate.id)
                      .flatMap((entry) => entry.fifoAllocations ?? [])
                      .reduce((sum, allocation) => sum + allocation.qty, 0);
                    const issued = candidate.fifoAllocations!.reduce((sum, allocation) => sum + allocation.qty, 0);
                    return (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.slipNumber} — {candidate.partyName} — {candidate.linkedSku} — مانده: {toPersianDigits(Number((issued - returned).toFixed(3)))}
                      </option>
                    );
                  })}
                </select>
              )}
              {slipType !== 'برگه مرجوعی' && inventory && inventory.length > 0 && (
                <select
                  value={slipSku}
                  onChange={(e) => setSlipSku(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                >
                  <option value="">اتصال به کالای FIFO (اختیاری)</option>
                  {inventory.map((it) => (
                    <option key={it.id} value={it.sku}>
                      {it.sku} — {it.name} ({toPersianDigits(it.qtyOnHand)} {it.unit})
                    </option>
                  ))}
                </select>
              )}
              <input type="text" value={slipParty} onChange={(e) => setSlipParty(e.target.value)} placeholder="نام طرف‌حساب..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="number" value={slipWeight} onChange={(e) => setSlipWeight(e.target.value)} placeholder="وزن کل (کیلوگرم)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" value={slipDriver} onChange={(e) => setSlipDriver(e.target.value)} placeholder="نام راننده و پلاک..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <button type="submit" className="py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                {slipSku ? 'صدور حواله و به‌روزرسانی FIFO' : 'صدور حواله انبار'}
              </button>
              <div className="hidden sm:block text-[10.5px] text-light-on-surface-variant text-center">
                <kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Tab</kbd> فیلد بعدی ·{' '}
                <kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Enter</kbd> ثبت
              </div>
            </form>
          </div>
        )}

        {whTab === 'bom' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">فرمول‌های ساخت و نرخ ضایعات تولید (BOM)</div>
              {bomFormulas.map((bm) => {
                const batchesVal = Math.max(1, Number(bomRunBatches[bm.id] ?? '1') || 1);
                const netYieldKg = Number(
                  (batchesVal * bm.batchSizeKg * (1 - bm.wastePct / 100)).toFixed(1)
                );
                const estRawCost = bm.components.reduce((sum, comp) => {
                  const invMatch = inventory.find((it) => it.sku === comp.sku);
                  const unitCost = invMatch?.fifoUnitCost ?? 850_000;
                  return sum + comp.qtyPerBatch * batchesVal * unitCost;
                }, 0);
                return (
                  <div key={bm.id} className="p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant dark:border-dark-outline-variant space-y-2">
                    <div className="flex flex-wrap justify-between gap-2 font-bold">
                      <span>
                        <span className="font-mono me-1.5">{bm.outputSku}</span>
                        {bm.outputName}
                      </span>
                      <span className="text-rose-600 dark:text-rose-400">نرخ ضایعات: {toPersianDigits(bm.wastePct)}٪</span>
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      بچ استاندارد: {toPersianDigits(bm.batchSizeKg)} کیلوگرم | خروجی خالص برای {toPersianDigits(batchesVal)} بچ: <strong>{toPersianDigits(netYieldKg)} کیلوگرم</strong> | برآورد مصرف مواد FIFO: <strong className="sensitive-money">{formatMoney(estRawCost, currencyUnit)}</strong>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {bm.components.map((c, idx) => {
                        const invMatch = inventory.find((it) => it.sku === c.sku);
                        const needed = c.qtyPerBatch * batchesVal;
                        const enough = !invMatch || invMatch.qtyOnHand >= needed;
                        return (
                          <span
                            key={idx}
                            className={`px-2 py-0.5 rounded border text-[10.5px] ${
                              enough
                                ? 'bg-white dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant'
                                : 'bg-rose-500/10 border-rose-400/50 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {c.name}: {toPersianDigits(needed)} kg
                            {invMatch ? ` (موجودی: ${toPersianDigits(invMatch.qtyOnHand)})` : ''}
                          </span>
                        );
                      })}
                    </div>
                    {onExecuteBomProduction && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <label className="inline-flex items-center gap-1.5 text-[11px]">
                          <span>تعداد بچ:</span>
                          <input
                            type="number"
                            min={1}
                            dir="ltr"
                            value={bomRunBatches[bm.id] ?? '1'}
                            onChange={(e) =>
                              setBomRunBatches((prev) => ({ ...prev, [bm.id]: e.target.value }))
                            }
                            className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono"
                          />
                        </label>
                        <input
                          type="text"
                          value={bomRunWarehouse}
                          onChange={(e) => setBomRunWarehouse(e.target.value)}
                          placeholder="انبار محصول نهایی"
                          className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await onExecuteBomProduction({
                              formula: bm,
                              batches: batchesVal,
                              targetWarehouse: bomRunWarehouse,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">factory</span>
                          اجرای دستور تولید و صدور سند
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!bomName.trim()) return;
                const committed = await onAddBomFormula({
                  id: `bom-${Date.now()}`,
                  outputSku: `PRD-${100 + bomFormulas.length}`,
                  outputName: bomName.trim(),
                  batchSizeKg: Math.max(1, Number(bomBatchKg) || 100),
                  wastePct: Math.max(0, Number(bomWastePct) || 0),
                  components: [{ sku: 'RAW-01', name: bomCompName, qtyPerBatch: Number(bomCompQty) || 95 }],
                });
                if (committed) setBomName('');
              }}
              className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="font-title text-[14px] font-bold">+ تعریف فرمول تولید جدید</div>
              <input type="text" value={bomName} onChange={(e) => setBomName(e.target.value)} placeholder="نام محصول خروجی..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="number" value={bomBatchKg} onChange={(e) => setBomBatchKg(e.target.value)} placeholder="وزن بچ (kg)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
                <input type="number" step="0.1" value={bomWastePct} onChange={(e) => setBomWastePct(e.target.value)} placeholder="درصد ضایعات" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </div>
              <input type="text" value={bomCompName} onChange={(e) => setBomCompName(e.target.value)} placeholder="ماده اولیه اصلی..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="number" value={bomCompQty} onChange={(e) => setBomCompQty(e.target.value)} placeholder="مقدار مصرف ماده اولیه" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <button type="submit" className="py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                ثبت فرمول BOM
              </button>
            </form>
          </div>
        )}

        {whTab === 'installments' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-[12px]">
            <div className="lg:col-span-2 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-2.5">
              <div className="font-title text-[14px] font-bold">دفترچه فروش اقساطی مشتریان</div>
              {installments.map((ins) => (
                <div key={ins.id} className="p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <div className="font-bold">
                      {ins.customerName} ({ins.contractNumber})
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      کل قرارداد: {formatMoney(ins.totalAmountIrr, currencyUnit)} · پیش‌پرداخت: {formatMoney(ins.downPaymentIrr, currencyUnit)} · اقساط وصولی: {toPersianDigits(ins.paidCount)}/{toPersianDigits(ins.installmentsCount)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPrintInstallment(ins)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">print</span>
                      چاپ قرارداد
                    </button>
                    <button
                      type="button"
                      disabled={ins.paidCount >= ins.installmentsCount}
                      onClick={() => onCollectInstallment(ins.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      ثبت وصول قسط ({formatMoney(ins.monthlyAmountIrr, currencyUnit)})
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!instCustomer.trim()) return;
                const total = Math.max(10_000_000, Number(instTotal) || 300_000_000);
                const down = Math.min(total, Math.max(0, Number(instDown) || 0));
                const count = Math.max(1, Number(instMonths) || 6);
                onAddInstallmentPlan({
                  id: `inst-${Date.now()}`,
                  contractNumber: `INS-1404-${String(Date.now()).slice(-3)}`,
                  customerName: instCustomer.trim(),
                  totalAmountIrr: total,
                  downPaymentIrr: down,
                  installmentsCount: count,
                  paidCount: 0,
                  monthlyAmountIrr: Math.round((total - down) / count),
                  nextDueDate: getTodayShamsi(),
                });
                setInstCustomer('');
              }}
              className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-col gap-2.5"
            >
              <div className="font-title text-[14px] font-bold">+ تعریف قرارداد اقساطی</div>
              <input type="text" value={instCustomer} onChange={(e) => setInstCustomer(e.target.value)} placeholder="نام مشتری..." className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="number" value={instTotal} onChange={(e) => setInstTotal(e.target.value)} placeholder="مبلغ کل قرارداد (ریال)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="number" value={instDown} onChange={(e) => setInstDown(e.target.value)} placeholder="پیش‌پرداخت (ریال)" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="number" value={instMonths} onChange={(e) => setInstMonths(e.target.value)} placeholder="تعداد اقساط" className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <button type="submit" className="py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                ثبت قرارداد اقساط
              </button>
              <div className="hidden sm:block text-[10.5px] text-light-on-surface-variant text-center">
                <kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Tab</kbd> فیلد بعدی ·{' '}
                <kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Enter</kbd> ثبت
              </div>
            </form>
          </div>
        )}

        {/* Printable Warehouse Slip Modal */}
        {printSlip && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
            role="dialog"
            aria-modal="true"
            onClick={() => setPrintSlip(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-2xl bg-white text-slate-900 border border-slate-300 p-6 shadow-2xl space-y-4 print-sheet text-[12px]"
            >
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div>
                  <h2 className="font-bold text-[16px]">{company.companyName}</h2>
                  <p className="text-[11px] text-slate-600">فرم رسمی {printSlip.slipType}</p>
                </div>
                <div className="text-end font-mono text-[11px]">
                  <div>شماره حواله: <strong>{printSlip.slipNumber}</strong></div>
                  <div>تاریخ: {printSlip.date}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>تحویل‌گیرنده / طرف‌حساب: <strong>{printSlip.partyName}</strong></div>
                <div>انبار مبدا: <strong>{printSlip.warehouse}</strong></div>
                <div>راننده / حامل: <strong>{printSlip.driverName}</strong></div>
                <div>وزن کل: <strong className="tabular-nums">{toPersianDigits(printSlip.totalWeightKg)} کیلوگرم</strong></div>
                {printSlip.linkedSku && (
                  <div className="col-span-2">کد کالای متصل (FIFO): <strong className="font-mono">{printSlip.linkedSku}</strong></div>
                )}
              </div>
              <div className="grid grid-cols-3 gap-4 pt-8 text-center text-[11px] font-semibold">
                <div className="border-t border-slate-400 pt-2">امضای انباردار</div>
                <div className="border-t border-slate-400 pt-2">امضای راننده / حامل</div>
                <div className="border-t border-slate-400 pt-2">امضای تحویل‌گیرنده</div>
              </div>
              <div className="flex justify-end gap-2 pt-2 no-print">
                <button type="button" onClick={() => setPrintSlip(null)} className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 cursor-pointer">بستن</button>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">print</span>
                  چاپ حواله
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Printable Installment Contract Modal */}
        {printInstallment && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
            role="dialog"
            aria-modal="true"
            onClick={() => setPrintInstallment(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white text-slate-900 border border-slate-300 p-6 shadow-2xl space-y-4 print-sheet text-[12px]"
            >
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div>
                  <h2 className="font-bold text-[16px]">قرارداد رسمی فروش اقساطی</h2>
                  <p className="text-[11px] text-slate-600">فروشنده: {company.companyName}</p>
                </div>
                <div className="text-end font-mono text-[11px]">
                  <div>شماره قرارداد: <strong>{printInstallment.contractNumber}</strong></div>
                  <div>تاریخ سررسید بعدی: {printInstallment.nextDueDate}</div>
                </div>
              </div>
              <div className="space-y-1.5 leading-relaxed">
                <p>
                  خریدار محترم <strong>{printInstallment.customerName}</strong> متعهد به پرداخت مبلغ کل{' '}
                  <strong className="tabular-nums">{formatMoney(printInstallment.totalAmountIrr, currencyUnit)}</strong>{' '}
                  ({numberToPersianWords(printInstallment.totalAmountIrr, currencyUnit)}) بابت خرید اقساطی می‌باشد.
                </p>
                <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <div>
                    <div className="text-[10.5px] text-slate-500">پیش‌پرداخت</div>
                    <div className="font-bold tabular-nums">{formatMoney(printInstallment.downPaymentIrr, currencyUnit)}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">تعداد اقساط</div>
                    <div className="font-bold tabular-nums">{toPersianDigits(printInstallment.installmentsCount)} قسط</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-slate-500">مبلغ هر قسط</div>
                    <div className="font-bold tabular-nums">{formatMoney(printInstallment.monthlyAmountIrr, currencyUnit)}</div>
                  </div>
                </div>
              </div>
              <table className="w-full text-right border-collapse border border-slate-300 text-[11px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="p-2 border border-slate-300">ردیف قسط</th>
                    <th className="p-2 border border-slate-300">مبلغ قسط</th>
                    <th className="p-2 border border-slate-300 text-center">وضعیت</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: printInstallment.installmentsCount }).map((_, idx) => {
                    const paid = idx < printInstallment.paidCount;
                    return (
                      <tr key={idx}>
                        <td className="p-1.5 border border-slate-300">قسط {toPersianDigits(idx + 1)}</td>
                        <td className="p-1.5 border border-slate-300 tabular-nums">{formatMoney(printInstallment.monthlyAmountIrr, currencyUnit)}</td>
                        <td className="p-1.5 border border-slate-300 text-center font-semibold">
                          {paid ? 'وصول‌شده' : 'در انتظار سررسید'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="grid grid-cols-2 gap-8 pt-8 text-center text-[11px] font-semibold">
                <div className="border-t border-slate-400 pt-2">مهر و امضای فروشنده ({company.companyName})</div>
                <div className="border-t border-slate-400 pt-2">امضای خریدار ({printInstallment.customerName})</div>
              </div>
              <div className="flex justify-end gap-2 pt-2 no-print">
                <button type="button" onClick={() => setPrintInstallment(null)} className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 cursor-pointer">بستن</button>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">print</span>
                  چاپ قرارداد
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // STUDIO MODE: Brand Identity & Print Designer Studio
  const accentHex = ACCENT_HEX_MAP[invoiceSettings.accentColor];
  return (
    <section className="flex flex-col gap-4" aria-label="استودیو برند و هویت چاپ">
      <div className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-title text-[16px] font-bold">
            استودیو طراحی برند، سربرگ اختصاصی و هویت چاپ فاکتور
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            سفارشی‌سازی زنده لوگو، فونت چاپ، رنگ سازمانی سربرگ، شرایط پرداخت و پیش‌نمایش چاپ واقعی
          </p>
        </div>
        <button
          type="button"
          onClick={onPrintSampleInvoice}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">print</span>
          <span>چاپ نمونه استودیو با فاکتور واقعی</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[12px]">
        <div className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant glass-bento p-4 rounded-2xl space-y-3">
          <div className="font-title text-[14px] font-bold">تنظیمات هویت بصری برگه</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">عنوان سربرگ فاکتور</span>
              <input
                type="text"
                value={invoiceSettings.customTitle}
                onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, customTitle: e.target.value })}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">اندازه کاغذ</span>
              <select
                value={invoiceSettings.paperSize}
                onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, paperSize: e.target.value as InvoicePaperSize })}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                <option value="A4">A4 استاندارد</option>
                <option value="A5">A5 نیم‌برگ</option>
                <option value="thermal_80mm">فیش ۸۰mm</option>
                <option value="thermal_58mm">فیش ۵۸mm</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">فونت چاپ</span>
              <select
                value={invoiceSettings.fontFamily ?? 'vazirmatn'}
                onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, fontFamily: e.target.value as InvoiceFontFamily })}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                <option value="vazirmatn">وزیرمتن</option>
                <option value="iransans">ایران‌سنس</option>
                <option value="shabnam">شبنم</option>
                <option value="tahoma">تاهوما</option>
                <option value="naskh">نسخ / اداری</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">جایگاه لوگو</span>
              <select
                value={invoiceSettings.logoPosition}
                onChange={(e) =>
                  onUpdateInvoiceSettings({ ...invoiceSettings, logoPosition: e.target.value as 'right' | 'center' | 'left' })
                }
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                <option value="right">سمت راست</option>
                <option value="center">وسط سربرگ</option>
                <option value="left">سمت چپ</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">متن پانوشت و شرایط حقوقی ذیل فاکتور</span>
            <textarea
              rows={2}
              value={invoiceSettings.footerTerms}
              onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, footerTerms: e.target.value })}
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <label className="px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">
              آپلود لوگو (PNG / SVG)
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      onUpdateInvoiceSettings({ ...invoiceSettings, logoDataUrl: reader.result });
                      onNotify('لوگوی اختصاصی استودیو به‌روزرسانی شد.');
                    }
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => onNotify('تنظیمات استودیو برند ذخیره و در موتور چاپ اعمال شد.')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
            >
              تایید و اعمال برندینگ
            </button>
          </div>
        </div>

        {/* Live Studio Preview Sheet */}
        <div className="glass-bento p-4 sm:p-5 rounded-2xl bg-white text-slate-900 border border-slate-300 shadow-lg space-y-3 min-w-0">
          <div
            className="p-3 rounded-xl text-white flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: accentHex }}
          >
            {invoiceSettings.logoDataUrl ? (
              <img src={invoiceSettings.logoDataUrl} alt="لوگو" className="h-10 object-contain rounded bg-white/90 p-1" />
            ) : (
              <div className="w-10 h-10 rounded bg-white/20 flex items-center justify-center font-bold shrink-0">BH</div>
            )}
            <div className="text-center flex-1 min-w-[140px]">
              <div className="font-bold text-[15px]">{invoiceSettings.customTitle}</div>
              <div className="text-[11px] opacity-90">{company.companyName}</div>
            </div>
            <div className="text-[10.5px] font-mono text-end">
              <div>شناسه ملی: {company.nationalId}</div>
              <div>کاغذ: {invoiceSettings.paperSize}</div>
            </div>
          </div>
          <div className="text-[11px] text-slate-600 flex flex-wrap justify-between gap-1 border-b border-slate-200 pb-2">
            <span>نشانی: {invoiceSettings.sellerAddress}</span>
            <span>تلفن: {invoiceSettings.sellerPhone}</span>
          </div>
          <div className="rounded-lg border border-slate-200 p-2 text-[11px]">
            <div className="font-bold mb-1">نمونه سطر اقلام:</div>
            <div className="flex flex-wrap justify-between gap-1">
              <span>نخ پلی‌استر DTY 150/48 · ۱۰ کارتن</span>
              <span className="font-mono font-semibold">۲۴۰,۰۰۰,۰۰۰ ریال</span>
            </div>
          </div>
          <div className="text-[10.5px] text-slate-500 border-t border-slate-200 pt-2">
            {invoiceSettings.footerTerms}
          </div>
        </div>
      </div>
    </section>
  );
};
