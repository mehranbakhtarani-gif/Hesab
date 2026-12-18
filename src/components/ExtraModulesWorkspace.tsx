import React, { useMemo, useState } from 'react';
import { computeLiveCostCenterActuals, runAccountingIntegrityAudit } from '../data/accountingCore';
import { formatMoney, getTodayShamsi, matchesSearchQuery, numberToPersianWords, toPersianDigits } from '../data/accountingData';
import { calculateIranPayrollItem } from '../data/enterpriseEngines';
import {
  AccountNode,
  BankTransaction,
  ChequeItem,
  CostCenterRecord,
  CurrencyUnit,
  EmployeeRecord,
  FifoCostLayer,
  ImportDossier,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
  SubcontractJob,
} from '../types';

interface ExtraModulesWorkspaceProps {
  mode: 'accounts' | 'audit' | 'commercial' | 'corporate';
  accounts: AccountNode[];
  onAddAccount: (node: AccountNode) => void;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  fifoLayers?: FifoCostLayer[];
  bankTxs?: BankTransaction[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  employees: EmployeeRecord[];
  onAddEmployee: (emp: EmployeeRecord) => void;
  onPostPayrollRun?: () => void;
  costCenters: CostCenterRecord[];
  onAddCostCenter?: (cc: CostCenterRecord) => void;
  onUpdateCostCenter?: (cc: CostCenterRecord) => void;
  onDeleteCostCenter?: (id: string) => void;
  importDossiers: ImportDossier[];
  onAddImportDossier: (dossier: ImportDossier) => void;
  onClearImportDossier?: (payload: {
    dossierId: string;
    exchangeRateIrr: number;
    freightIrr: number;
    targetWarehouse: string;
    sku: string;
    productName: string;
    unit: string;
    qty: number;
  }) => void;
  defaultFxRate?: number;
  companyName?: string;
  subcontractJobs: SubcontractJob[];
  onAddSubcontractJob?: (job: SubcontractJob) => void;
  onUpdateSubcontractStatus?: (id: string, status: SubcontractJob['status']) => void;
  onPostSubcontractFee?: (id: string) => void;
  currencyUnit: CurrencyUnit;
  onRenumberJournals: () => void;
  onUpgradeSingleLineJournals?: () => void;
  onSyncFifoValues?: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onSelectAccount: (code: string, title: string) => void;
}

export const ExtraModulesWorkspace: React.FC<ExtraModulesWorkspaceProps> = ({
  mode,
  accounts,
  onAddAccount,
  journals,
  invoices,
  inventory,
  fifoLayers = [],
  bankTxs = [],
  cheques,
  parties,
  employees,
  onAddEmployee,
  onPostPayrollRun,
  costCenters,
  onAddCostCenter,
  onUpdateCostCenter,
  onDeleteCostCenter,
  importDossiers,
  onAddImportDossier,
  onClearImportDossier,
  defaultFxRate = 685_000,
  companyName = 'بیلیون حساب',
  subcontractJobs,
  onAddSubcontractJob,
  onUpdateSubcontractStatus,
  onPostSubcontractFee,
  currencyUnit,
  onRenumberJournals,
  onUpgradeSingleLineJournals,
  onSyncFifoValues,
  onNavigateTab,
  onSelectAccount,
}) => {
  // Chart of accounts filters
  const [accSearch, setAccSearch] = useState('');
  const [accLevel, setAccLevel] = useState<'all' | 'group' | 'kol' | 'moein'>('all');
  const [newAccCode, setNewAccCode] = useState('');
  const [newAccTitle, setNewAccTitle] = useState('');
  const [newAccGroup, setNewAccGroup] = useState<AccountNode['group']>('دارایی');

  // Commercial modal/form state
  const [cotageNumber, setCotageNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [goodsDesc, setGoodsDesc] = useState('');
  const [foreignTotal, setForeignTotal] = useState('12000');

  // Customs clearance calculator state
  const [clearanceTarget, setClearanceTarget] = useState<ImportDossier | null>(null);
  const [clFxRate, setClFxRate] = useState(String(defaultFxRate));
  const [clFreight, setClFreight] = useState('35000000');
  const [clWarehouse, setClWarehouse] = useState('انبار مرکزی تهران');
  const [clSku, setClSku] = useState('');
  const [clQty, setClQty] = useState('1000');
  const [clUnit, setClUnit] = useState('کیلوگرم');

  // Corporate tabs
  const [corpTab, setCorpTab] = useState<'payroll' | 'cost_centers'>('payroll');
  const [empName, setEmpName] = useState('');
  const [empSalary, setEmpSalary] = useState('240000000');
  const [payslipEmp, setPayslipEmp] = useState<EmployeeRecord | null>(null);
  const [guideOpen, setGuideOpen] = useState<Record<string, boolean>>({});

  // Subcontract creation form
  const [subOrderNo, setSubOrderNo] = useState('');
  const [subContractor, setSubContractor] = useState('');
  const [subProcess, setSubProcess] = useState<SubcontractJob['processType']>('رنگرزی');
  const [subInKg, setSubInKg] = useState('500');
  const [subOutKg, setSubOutKg] = useState('485');
  const [subWageKg, setSubWageKg] = useState('145000');

  // Cost Center CRUD state
  const [editingCcId, setEditingCcId] = useState<string | null>(null);
  const [ccCode, setCcCode] = useState('');
  const [ccName, setCcName] = useState('');
  const [ccManager, setCcManager] = useState('');
  const [ccBudget, setCcBudget] = useState('120000000');
  const [ccStatus, setCcStatus] = useState<CostCenterRecord['status']>('فعال');
  const liveCostActuals = useMemo(
    () => computeLiveCostCenterActuals(costCenters, journals),
    [costCenters, journals]
  );

  const integrityAudit = useMemo(
    () =>
      runAccountingIntegrityAudit({
        journals,
        invoices,
        inventory,
        fifoLayers,
        cheques,
        bankTxs,
        parties,
      }),
    [journals, invoices, inventory, fifoLayers, cheques, bankTxs, parties]
  );

  const filteredAccounts = useMemo(
    () =>
      accounts.filter((a) => {
        if (accLevel !== 'all' && a.level !== accLevel) return false;
        if (accSearch.trim() && !matchesSearchQuery(`${a.code} ${a.title} ${a.group}`, accSearch)) {
          return false;
        }
        return true;
      }),
    [accounts, accLevel, accSearch]
  );

  if (mode === 'accounts') {
    return (
      <div className="flex flex-col gap-3.5">
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-title text-[16px] font-bold">کدینگ حساب‌ها (گروه، کل و معین)</h1>
              <p className="text-[12px] text-light-on-surface-variant">
                ساختار استاندارد کدینگ حسابداری ایران — {toPersianDigits(accounts.length)} سرفصل فعال
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'group', 'kol', 'moein'] as const).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setAccLevel(lv)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    accLevel === lv ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  {lv === 'all' ? 'همه سطوح' : lv === 'group' ? 'گروه' : lv === 'kol' ? 'کل' : 'معین'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 text-[12px]">
            <input
              type="text"
              value={accSearch}
              onChange={(e) => setAccSearch(e.target.value)}
              placeholder="جستجوی کد یا عنوان حساب..."
              className="sm:col-span-2 lg:col-span-4 px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="text"
              dir="ltr"
              value={newAccCode}
              onChange={(e) => setNewAccCode(e.target.value)}
              placeholder="کد معین جدید (مثلاً 10409)"
              className="lg:col-span-2 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <input
              type="text"
              value={newAccTitle}
              onChange={(e) => setNewAccTitle(e.target.value)}
              placeholder="عنوان حساب جدید..."
              className="lg:col-span-3 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <select
              value={newAccGroup}
              onChange={(e) => setNewAccGroup(e.target.value as AccountNode['group'])}
              className="lg:col-span-2 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            >
              {(['دارایی', 'بدهی', 'سرمایه', 'درآمد', 'هزینه'] as const).map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                if (!newAccCode.trim() || !newAccTitle.trim()) return;
                onAddAccount({
                  code: newAccCode.trim(),
                  title: newAccTitle.trim(),
                  level: newAccCode.trim().length <= 1 ? 'group' : newAccCode.trim().length <= 3 ? 'kol' : 'moein',
                  group: newAccGroup,
                  normalSide: newAccGroup === 'دارایی' || newAccGroup === 'هزینه' ? 'بد' : 'بس',
                });
                setNewAccCode('');
                setNewAccTitle('');
              }}
              className="lg:col-span-1 px-2.5 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
            >
              افزودن
            </button>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento">
          {/* Mobile Card View (<md) */}
          <div className="md:hidden space-y-2">
            {filteredAccounts.map((acc) => (
              <div key={acc.code} className="bh-mobile-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[13px] truncate">{acc.title}</div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      <span className="font-mono font-semibold">{acc.code}</span> · {acc.level === 'group' ? 'گروه' : acc.level === 'kol' ? 'کل' : 'معین'} · {acc.group}
                    </div>
                  </div>
                  <span className="text-[10.5px] font-semibold text-light-on-surface-variant shrink-0">
                    {acc.normalSide === 'بد' ? 'بدهکار' : 'بستانکار'}
                  </span>
                </div>
                <div className="flex justify-end pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                  <button
                    type="button"
                    onClick={() => onSelectAccount(acc.code, acc.title)}
                    className="px-3 h-9 rounded-lg bg-light-primary/10 text-light-primary text-[11.5px] font-semibold cursor-pointer"
                  >
                    مشاهده گردش
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[65vh] bh-table-sticky-head">
          <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">کد حساب</th>
                <th className="py-2 px-2">سطح</th>
                <th className="py-2 px-2">عنوان سرفصل</th>
                <th className="py-2 px-2">گروه</th>
                <th className="py-2 px-2 text-center">ماهیت</th>
                <th className="py-2 px-2 text-end">گردش</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {filteredAccounts.map((acc) => (
                <tr key={acc.code} className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50">
                  <td className="py-2 px-2 font-mono font-bold">{acc.code}</td>
                  <td className="py-2 px-2 text-[11px]">
                    {acc.level === 'group' ? 'گروه' : acc.level === 'kol' ? 'کل' : 'معین'}
                  </td>
                  <td className={`py-2 px-2 font-semibold ${acc.level === 'moein' ? 'ps-6' : acc.level === 'kol' ? 'ps-3' : ''}`}>
                    {acc.title}
                  </td>
                  <td className="py-2 px-2">{acc.group}</td>
                  <td className="py-2 px-2 text-center">{acc.normalSide === 'بد' ? 'بدهکار' : 'بستانکار'}</td>
                  <td className="py-2 px-2 text-end">
                    <button
                      type="button"
                      onClick={() => onSelectAccount(acc.code, acc.title)}
                      className="px-2.5 py-1 rounded bg-light-primary/10 text-light-primary text-[11px] font-semibold cursor-pointer"
                    >
                      مشاهده گردش
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </article>
      </div>
    );
  }

  if (mode === 'audit') {
    const scoreTone =
      integrityAudit.scorePct >= 90
        ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
        : integrityAudit.scorePct >= 70
        ? 'text-amber-700 dark:text-amber-300 bg-amber-500/15 border-amber-500/30'
        : 'text-rose-700 dark:text-rose-300 bg-rose-500/15 border-rose-500/30';
    return (
      <div className="flex flex-col gap-3.5">
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className={`w-14 h-14 rounded-2xl border flex flex-col items-center justify-center shrink-0 ${scoreTone}`}>
              <span className="font-headline text-[18px] font-bold leading-none tabular-nums">
                {toPersianDigits(integrityAudit.scorePct)}
              </span>
              <span className="text-[9.5px] font-bold mt-0.5">از ۱۰۰</span>
            </div>
            <div className="min-w-0">
              <h1 className="font-title text-[16px] font-bold">مرکز حسابرسی هوشمند، کنترل داخلی و سلامت تراز</h1>
              <p className="text-[12px] text-light-on-surface-variant">
                {toPersianDigits(integrityAudit.passCount)} کنترل سالم ·{' '}
                {toPersianDigits(integrityAudit.warningCount)} هشدار ·{' '}
                {toPersianDigits(integrityAudit.errorCount)} خطای بحرانی
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onUpgradeSingleLineJournals && integrityAudit.singleLineJournalIds.length > 0 && (
              <button
                type="button"
                onClick={onUpgradeSingleLineJournals}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[16px]">auto_fix_high</span>
                دوطرفه کردن اسناد تک‌خطی
              </button>
            )}
            {onSyncFifoValues && integrityAudit.fifoMismatchSkus.length > 0 && (
              <button
                type="button"
                onClick={onSyncFifoValues}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[16px]">sync</span>
                همگام‌سازی ارزش FIFO
              </button>
            )}
            <button
              type="button"
              onClick={onRenumberJournals}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px]">format_list_numbered</span>
              مرتب‌سازی و شماره‌گذاری مجدد اسناد
            </button>
          </div>
        </article>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {integrityAudit.findings.map((chk) => (
            <article
              key={chk.id}
              className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col justify-between gap-2.5 text-[12px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10.5px] font-bold text-light-on-surface-variant">{chk.category}</span>
                  <h2 className="font-bold text-[13.5px] mt-0.5">{chk.title}</h2>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                    chk.severity === 'pass'
                      ? 'bg-success-container text-on-success-container'
                      : chk.severity === 'error'
                      ? 'bg-light-error-container text-light-on-error-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {chk.severity === 'pass' ? 'سالم' : `${toPersianDigits(chk.count)} مورد`}
                </span>
              </div>
              <p className="text-light-on-surface-variant leading-relaxed">{chk.details}</p>
              {chk.affectedRefs && chk.affectedRefs.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {chk.affectedRefs.map((ref) => (
                    <span
                      key={ref}
                      className="px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[10.5px]"
                    >
                      {ref}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {chk.repairAction === 'upgrade_single_line' && onUpgradeSingleLineJournals && (
                  <button
                    type="button"
                    onClick={onUpgradeSingleLineJournals}
                    className="px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                  >
                    اصلاح خودکار
                  </button>
                )}
                {chk.repairAction === 'sync_fifo_values' && onSyncFifoValues && (
                  <button
                    type="button"
                    onClick={onSyncFifoValues}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer"
                  >
                    تراز کردن با لایه‌ها
                  </button>
                )}
                {chk.repairAction === 'renumber_journals' && (
                  <button
                    type="button"
                    onClick={onRenumberJournals}
                    className="px-2.5 py-1 rounded-lg bg-light-primary/15 text-light-primary dark:text-dark-primary text-[11px] font-semibold cursor-pointer"
                  >
                    شماره‌گذاری مجدد
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateTab(chk.targetTab)}
                  className="px-3 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold hover:border-light-primary cursor-pointer"
                >
                  بررسی و رفع در ماژول
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'commercial') {
    return (
      <div className="flex flex-col gap-3.5">
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="font-title text-[16px] font-bold">بازرگانی خارجی، پرونده کوتاژ گمرکی و برون‌سپاری کارمزدی</h1>
            <button
              type="button"
              onClick={() => setGuideOpen((g) => ({ ...g, customs: !g.customs }))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer min-h-[32px]"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">help_outline</span>
              راهنمای تخصصی کوتاژ و بهای تمام‌شده
            </button>
          </div>
          {guideOpen.customs && (
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] leading-relaxed text-light-on-surface-variant space-y-1">
              <p><strong className="text-light-on-surface dark:text-dark-on-surface">فرمول بهای تمام‌شده (Landed Cost):</strong> ارزش ارزی × نرخ تسعیر روز + حقوق ورودی و عوارض گمرکی + کرایه حمل و بیمه.</p>
              <p>با کلیک روی «ترخیص و ورود FIFO»، یک لایه بهای تمام‌شده دقیق در انبار ایجاد و سند مرکب حسابداری به‌صورت خودکار صادر می‌شود.</p>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[12px]">
            <input
              type="text"
              dir="ltr"
              value={cotageNumber}
              onChange={(e) => setCotageNumber(e.target.value)}
              placeholder="شماره کوتاژ (COT-...)"
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <input
              type="text"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="نام تامین‌کننده خارجی..."
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="text"
              value={goodsDesc}
              onChange={(e) => setGoodsDesc(e.target.value)}
              placeholder="شرح محموله گمرکی..."
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="number"
              dir="ltr"
              value={foreignTotal}
              onChange={(e) => setForeignTotal(e.target.value)}
              placeholder="ارزش ارزی (USD)"
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <button
              type="button"
              onClick={() => {
                if (!cotageNumber.trim() || !supplierName.trim()) return;
                onAddImportDossier({
                  id: `imp-${Date.now()}`,
                  cotageNumber: cotageNumber.trim(),
                  supplierName: supplierName.trim(),
                  customsOffice: 'گمرک شهید رجایی بندرعباس',
                  goodsDescription: goodsDesc.trim() || 'محموله وارداتی تجاری',
                  currencyCode: 'USD',
                  foreignTotal: Number(foreignTotal) || 0,
                  customsDutyIrr: Math.round((Number(foreignTotal) || 0) * 22_000),
                  etaDate: '۱۴۰۴/۱۰/۲۵',
                  status: 'در گمرک',
                });
                setCotageNumber('');
                setSupplierName('');
                setGoodsDesc('');
              }}
              className="sm:col-span-2 lg:col-span-1 px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer min-h-[36px]"
            >
              ثبت پرونده واردات
            </button>
          </div>
        </article>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento">
            <h2 className="font-title text-[14px] font-bold mb-2">پرونده‌های کوتاژ و ترخیص گمرک</h2>
            {/* Mobile Card View with Step Progress (<md) */}
            <div className="md:hidden space-y-2.5">
              {importDossiers.map((d) => {
                const cleared = d.status === 'ترخیص شده';
                return (
                  <div key={d.id} className="bh-mobile-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[12.5px] font-bold" dir="ltr">{d.cotageNumber}</div>
                        <div className="font-semibold text-[12.5px] truncate">{d.supplierName}</div>
                        <div className="text-[11px] text-light-on-surface-variant truncate">{d.goodsDescription}</div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                          cleared
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {d.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${cleared ? 'bg-success w-full' : 'bg-amber-500 w-1/2'}`}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-light-on-surface-variant">
                        <span>ثبت کوتاژ</span>
                        <span>در گمرک</span>
                        <span className={cleared ? 'font-bold text-success' : ''}>ترخیص و FIFO</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px] tabular-nums sensitive-money">
                      <span className="font-mono" dir="ltr">{d.foreignTotal.toLocaleString()} {d.currencyCode}</span>
                      <span>گمرک: {formatMoney(d.customsDutyIrr, currencyUnit, false)}</span>
                    </div>
                    {onClearImportDossier && !cleared && (
                      <button
                        type="button"
                        onClick={() => {
                          setClearanceTarget(d);
                          setClFxRate(String(defaultFxRate));
                          setClFreight('35000000');
                          setClSku(inventory[0]?.sku ?? `IMP-${d.cotageNumber}`);
                          setClQty('1000');
                        }}
                        className="w-full h-9 rounded-lg bg-light-primary text-white text-[11.5px] font-bold cursor-pointer"
                      >
                        ترخیص و ورود به FIFO
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[58vh] bh-table-sticky-head">
            <table className="w-full min-w-[520px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کوتاژ</th>
                  <th className="py-2 px-2">تامین‌کننده / شرح</th>
                  <th className="py-2 px-2 text-end">مبلغ ارزی</th>
                  <th className="py-2 px-2 text-end">حقوق گمرکی</th>
                  <th className="py-2 px-2 text-center">وضعیت</th>
                  {onClearImportDossier && <th className="py-2 px-2 text-center">عملیات ترخیص</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {importDossiers.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 px-2 font-mono font-bold">{d.cotageNumber}</td>
                    <td className="py-2 px-2">
                      <div className="font-semibold">{d.supplierName}</div>
                      <div className="text-[11px] text-light-on-surface-variant">{d.goodsDescription}</div>
                      {d.landedCostIrr && (
                        <div className="text-[10.5px] text-emerald-700 dark:text-emerald-300 font-semibold sensitive-money">
                          بهای تمام‌شده: {formatMoney(d.landedCostIrr, currencyUnit)}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-end font-mono" dir="ltr">
                      {d.foreignTotal.toLocaleString()} {d.currencyCode}
                    </td>
                    <td className="py-2 px-2 text-end sensitive-money">
                      {formatMoney(d.customsDutyIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                          d.status === 'ترخیص شده'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    {onClearImportDossier && (
                      <td className="py-2 px-2 text-center">
                        {d.status !== 'ترخیص شده' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setClearanceTarget(d);
                              setClFxRate(String(defaultFxRate));
                              setClFreight('35000000');
                              setClSku(inventory[0]?.sku ?? `IMP-${d.cotageNumber}`);
                              setClQty('1000');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            ترخیص و ورود FIFO
                          </button>
                        ) : (
                          <span className="text-[10.5px] text-light-on-surface-variant font-mono">
                            {d.clearedDate ?? 'ثبت‌شده'}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>

            {clearanceTarget && onClearImportDossier && (() => {
              const fx = Math.max(1, Number(clFxRate) || defaultFxRate);
              const freight = Math.max(0, Number(clFreight) || 0);
              const qty = Math.max(1, Number(clQty) || 1);
              const cifIrr = Math.round(clearanceTarget.foreignTotal * fx);
              const totalLanded = cifIrr + Math.max(0, clearanceTarget.customsDutyIrr) + freight;
              const unitCost = Math.round(totalLanded / qty);
              return (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
                  role="dialog"
                  aria-modal="true"
                  onClick={() => setClearanceTarget(null)}
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onClearImportDossier({
                        dossierId: clearanceTarget.id,
                        exchangeRateIrr: fx,
                        freightIrr: freight,
                        targetWarehouse: clWarehouse,
                        sku: clSku.trim() || `IMP-${clearanceTarget.cotageNumber}`,
                        productName: clearanceTarget.goodsDescription,
                        unit: clUnit,
                        qty,
                      });
                      setClearanceTarget(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-lg rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-5 flex flex-col gap-3 text-[12px]"
                  >
                    <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
                      <h3 className="font-title text-[14.5px] font-bold">
                        محاسبه بهای تمام‌شده و ترخیص کوتاژ {clearanceTarget.cotageNumber}
                      </h3>
                      <button type="button" onClick={() => setClearanceTarget(null)} className="cursor-pointer">
                        <span className="material-symbols-outlined">close</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">نرخ ارز تسعیر ({clearanceTarget.currencyCode} به ریال)</span>
                        <input type="number" dir="ltr" value={clFxRate} onChange={(e) => setClFxRate(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono" />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">کرایه حمل و بیمه ترخیص (ریال)</span>
                        <input type="number" dir="ltr" value={clFreight} onChange={(e) => setClFreight(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono" />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">کد کالای مقصد (SKU)</span>
                        <input type="text" dir="ltr" value={clSku} onChange={(e) => setClSku(e.target.value)} list="imp-sku-list" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono" />
                        <datalist id="imp-sku-list">
                          {inventory.map((it) => (
                            <option key={it.id} value={it.sku}>{it.name}</option>
                          ))}
                        </datalist>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">انبار مقصد</span>
                        <input type="text" value={clWarehouse} onChange={(e) => setClWarehouse(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant" />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">مقدار ترخیص‌شده</span>
                        <input type="number" min={1} dir="ltr" value={clQty} onChange={(e) => setClQty(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono" />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">واحد سنجش</span>
                        <input type="text" value={clUnit} onChange={(e) => setClUnit(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant" />
                      </label>
                    </div>
                    <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant space-y-1 text-[11.5px]">
                      <div className="flex justify-between"><span>بهای ارزی (CIF):</span><strong className="sensitive-money tabular-nums">{formatMoney(cifIrr, currencyUnit)}</strong></div>
                      <div className="flex justify-between"><span>حقوق ورودی گمرک:</span><strong className="sensitive-money tabular-nums">{formatMoney(clearanceTarget.customsDutyIrr, currencyUnit)}</strong></div>
                      <div className="flex justify-between"><span>کرایه حمل و بیمه:</span><strong className="sensitive-money tabular-nums">{formatMoney(freight, currencyUnit)}</strong></div>
                      <div className="flex justify-between pt-1 border-t border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary font-bold">
                        <span>جمع بهای تمام‌شده (Landed Cost):</span><span className="sensitive-money tabular-nums">{formatMoney(totalLanded, currencyUnit)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-bold">
                        <span>بهای تمام‌شده هر {clUnit} در لایه FIFO:</span><span className="sensitive-money tabular-nums">{formatMoney(unitCost, currencyUnit)}</span>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setClearanceTarget(null)} className="px-3.5 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer">انصراف</button>
                      <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">تایید ترخیص و صدور سند مرکب</button>
                    </div>
                  </form>
                </div>
              );
            })()}
          </article>

          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento flex flex-col gap-3">
            <h2 className="font-title text-[14px] font-bold">سفارش‌های تولید کارمزدی (رنگرزی / بافندگی)</h2>
            {onAddSubcontractJob && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-2.5 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]">
                <input
                  type="text"
                  dir="ltr"
                  value={subOrderNo}
                  onChange={(e) => setSubOrderNo(e.target.value)}
                  placeholder="کد سفارش (SUB-...)"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                />
                <input
                  type="text"
                  value={subContractor}
                  onChange={(e) => setSubContractor(e.target.value)}
                  placeholder="نام پیمانکار کارمزدی..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                />
                <select
                  aria-label="نوع فرایند کارمزدی"
                  value={subProcess}
                  onChange={(e) => setSubProcess(e.target.value as SubcontractJob['processType'])}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                >
                  <option value="رنگرزی">رنگرزی</option>
                  <option value="بافندگی">بافندگی</option>
                  <option value="برش صنعتی">برش صنعتی</option>
                  <option value="تکمیل و بسته‌بندی">تکمیل و بسته‌بندی</option>
                </select>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  value={subInKg}
                  onChange={(e) => setSubInKg(e.target.value)}
                  placeholder="وزن ورودی (ک‌گ)"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                />
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  value={subOutKg}
                  onChange={(e) => setSubOutKg(e.target.value)}
                  placeholder="وزن خروجی (ک‌گ)"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                />
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    dir="ltr"
                    min={1}
                    value={subWageKg}
                    onChange={(e) => setSubWageKg(e.target.value)}
                    placeholder="دستمزد هر ک‌گ"
                    className="w-full min-w-0 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!subOrderNo.trim() || !subContractor.trim()) return;
                      onAddSubcontractJob({
                        id: `sub-${Date.now()}`,
                        orderNumber: subOrderNo.trim(),
                        contractorName: subContractor.trim(),
                        processType: subProcess,
                        inputWeightKg: Math.max(1, Number(subInKg) || 1),
                        outputWeightKg: Math.max(1, Number(subOutKg) || 1),
                        wagePerKgIrr: Math.max(1, Number(subWageKg) || 0),
                        dueDate: getTodayShamsi(),
                        status: 'در حال تولید',
                      });
                      setSubOrderNo('');
                      setSubContractor('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]"
                  >
                    + ثبت
                  </button>
                </div>
              </div>
            )}
            {/* Mobile Card View with Step Progress (<md) */}
            <div className="md:hidden space-y-2.5">
              {subcontractJobs.map((j) => {
                const done = j.status === 'تکمیل‌شده';
                const posted = Boolean(j.journalDocNumber);
                const pctClass = posted ? 'w-full bg-success' : done ? 'w-2/3 bg-indigo-500' : 'w-1/3 bg-amber-500';
                return (
                  <div key={j.id} className="bh-mobile-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[12.5px] font-bold" dir="ltr">{j.orderNumber}</div>
                        <div className="font-semibold text-[12.5px] truncate">{j.contractorName}</div>
                        <div className="text-[11px] text-light-on-surface-variant">{j.processType}</div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                          done ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {j.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                        <div className={`h-full rounded-full transition-all duration-300 ${pctClass}`} />
                      </div>
                      <div className="flex justify-between text-[10px] text-light-on-surface-variant">
                        <span>در تولید</span>
                        <span className={done ? 'font-bold text-indigo-600 dark:text-indigo-300' : ''}>تکمیل‌شده</span>
                        <span className={posted ? 'font-bold text-success' : ''}>صدور سند</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11.5px] tabular-nums sensitive-money">
                      <span>{toPersianDigits(j.inputWeightKg)} / {toPersianDigits(j.outputWeightKg)} ک‌گ</span>
                      <span className="font-bold">{formatMoney(j.outputWeightKg * j.wagePerKgIrr, currencyUnit, false)}</span>
                    </div>
                    {onPostSubcontractFee && !posted && (
                      <button
                        type="button"
                        onClick={() => onPostSubcontractFee(j.id)}
                        className="w-full h-9 rounded-lg bg-indigo-600 text-white text-[11.5px] font-bold cursor-pointer"
                      >
                        صدور سند کارمزد
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto max-h-[58vh] bh-table-sticky-head">
            <table className="w-full min-w-[600px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کد سفارش</th>
                  <th className="py-2 px-2">پیمانکار / فرایند</th>
                  <th className="py-2 px-2 text-end">وزن ورودی/خروجی</th>
                  <th className="py-2 px-2 text-end">جمع کارمزد</th>
                  <th className="py-2 px-2 text-center">وضعیت</th>
                  {onPostSubcontractFee && <th className="py-2 px-2 text-center">سند کارمزد</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {subcontractJobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 px-2 font-mono font-bold">{j.orderNumber}</td>
                    <td className="py-2 px-2">
                      <div className="font-semibold">{j.contractorName}</div>
                      <div className="text-[11px] text-light-on-surface-variant">{j.processType}</div>
                    </td>
                    <td className="py-2 px-2 text-end tabular-nums">
                      {toPersianDigits(j.inputWeightKg)} / {toPersianDigits(j.outputWeightKg)} ک‌گ
                    </td>
                    <td className="py-2 px-2 text-end font-bold sensitive-money">
                      {formatMoney(j.outputWeightKg * j.wagePerKgIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      {onUpdateSubcontractStatus ? (
                        <select
                          aria-label={`وضعیت سفارش ${j.orderNumber}`}
                          value={j.status}
                          onChange={(e) =>
                            onUpdateSubcontractStatus(j.id, e.target.value as SubcontractJob['status'])
                          }
                          className={`px-2 py-1 rounded-full text-[11px] font-semibold cursor-pointer border border-transparent ${
                            j.status === 'تکمیل‌شده'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          <option value="در حال تولید">در حال تولید</option>
                          <option value="تکمیل‌شده">تکمیل‌شده</option>
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-semibold">
                          {j.status}
                        </span>
                      )}
                    </td>
                    {onPostSubcontractFee && (
                      <td className="py-2 px-2 text-center">
                        {j.journalDocNumber ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-mono font-bold whitespace-nowrap">
                            سند {j.journalDocNumber}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onPostSubcontractFee(j.id)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap min-h-[32px]"
                          >
                            صدور سند کارمزد
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </article>
        </div>
      </div>
    );
  }

  // Corporate: Payroll & Cost Centers
  return (
    <div className="flex flex-col gap-3.5">
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-title text-[16px] font-bold">حقوق و دستمزد (تامین اجتماعی)، مراکز هزینه و بودجه</h1>
          <p className="text-[12px] text-light-on-surface-variant">
            محاسبه خودکار حق بیمه ۷٪ کارمند، ۲۳٪ کارفرما، مالیات حقوق ۱۴۰۴ و انحراف بودجه مراکز هزینه
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCorpTab('payroll')}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
              corpTab === 'payroll' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            لیست حقوق و دستمزد ({toPersianDigits(employees.length)})
          </button>
          <button
            type="button"
            onClick={() => setCorpTab('cost_centers')}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
              corpTab === 'cost_centers' ? 'bg-light-primary text-white' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            مراکز هزینه و بودجه ({toPersianDigits(costCenters.length)})
          </button>
        </div>
      </article>

      {corpTab === 'payroll' ? (
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-bold">محاسبه لیست حقوق و صدور فیش رسمی پرسنل</span>
            <button
              type="button"
              onClick={() => setGuideOpen((g) => ({ ...g, payroll: !g.payroll }))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer min-h-[32px]"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">help_outline</span>
              راهنمای تخصصی فرمول حقوق، بیمه ۷٪/۲۳٪ و مالیات
            </button>
          </div>
          {guideOpen.payroll && (
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] leading-relaxed text-light-on-surface-variant space-y-1">
              <p><strong className="text-light-on-surface dark:text-dark-on-surface">حق بیمه تامین اجتماعی:</strong> سهم کارمند ۷٪ از حقوق و مزایای مشمول و سهم کارفرما ۲۳٪ (مجموعاً ۳۰٪) محاسبه می‌شود.</p>
              <p><strong className="text-light-on-surface dark:text-dark-on-surface">مالیات حقوق:</strong> پس از کسر معافیت پایه ماهانه سال مالی ۱۴۰۴، مازاد به صورت پلکانی محاسبه و از خالص پرداختی کسر می‌شود.</p>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[12px]">
            <input
              type="text"
              value={empName}
              onChange={(e) => setEmpName(e.target.value)}
              placeholder="نام و نام خانوادگی پرسنل جدید..."
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="number"
              dir="ltr"
              value={empSalary}
              onChange={(e) => setEmpSalary(e.target.value)}
              placeholder="حقوق پایه ماهانه (ریال)"
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <button
              type="button"
              onClick={() => {
                if (!empName.trim()) return;
                onAddEmployee({
                  id: `emp-${Date.now()}`,
                  personnelCode: `P-${101 + employees.length}`,
                  fullName: empName.trim(),
                  nationalId: `008100${1000 + employees.length}`,
                  department: 'عملیات مالی و انبار',
                  roleTitle: 'کارشناس مالی',
                  baseMonthlySalaryIrr: Math.max(100_000_000, Number(empSalary) || 200_000_000),
                  housingAllowanceIrr: 22_000_000,
                  groceryBonusIrr: 18_000_000,
                  childrenCount: 0,
                  active: true,
                });
                setEmpName('');
              }}
              className="px-3.5 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer min-h-[36px]"
            >
              + افزودن پرسنل
            </button>
            {onPostPayrollRun && (
              <button
                type="button"
                onClick={onPostPayrollRun}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer min-h-[36px]"
              >
                صدور سند اتوماتیک لیست حقوق
              </button>
            )}
          </div>

          {/* Mobile Card View (<md) */}
          <div className="md:hidden space-y-2.5">
            {employees.map((emp) => {
              const calc = calculateIranPayrollItem(emp);
              return (
                <div key={emp.id} className="bh-mobile-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[13px] truncate">{emp.fullName}</div>
                      <div className="text-[11px] text-light-on-surface-variant truncate">
                        <span className="font-mono">{emp.personnelCode}</span> · {emp.department} · {emp.roleTitle}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 rounded-lg p-2 tabular-nums sensitive-money">
                    <div className="flex justify-between gap-1">
                      <span className="text-light-on-surface-variant">ناخالص:</span>
                      <span className="font-semibold">{formatMoney(calc.grossPayIrr, currencyUnit, false)}</span>
                    </div>
                    <div className="flex justify-between gap-1">
                      <span className="text-light-on-surface-variant">بیمه ۷٪:</span>
                      <span>{formatMoney(calc.employeeInsuranceIrr, currencyUnit, false)}</span>
                    </div>
                    <div className="flex justify-between gap-1">
                      <span className="text-light-on-surface-variant">مالیات:</span>
                      <span>{formatMoney(calc.incomeTaxIrr, currencyUnit, false)}</span>
                    </div>
                    <div className="flex justify-between gap-1">
                      <span className="text-light-on-surface-variant">خالص:</span>
                      <span className="font-bold text-success">{formatMoney(calc.netPayIrr, currencyUnit, false)}</span>
                    </div>
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setPayslipEmp(emp)}
                      className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11.5px] font-semibold cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">print</span>
                      چاپ فیش حقوقی
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[65vh] bh-table-sticky-head">
          <table className="w-full min-w-[740px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">کد</th>
                <th className="py-2 px-2">نام پرسنل / واحد</th>
                <th className="py-2 px-2 text-end">حقوق و مزایا ناخالص</th>
                <th className="py-2 px-2 text-end">بیمه ۷٪ کارمند</th>
                <th className="py-2 px-2 text-end">بیمه ۲۳٪ کارفرما</th>
                <th className="py-2 px-2 text-end">مالیات حقوق</th>
                <th className="py-2 px-2 text-end">خالص پرداختی</th>
                <th className="py-2 px-2 text-center">فیش حقوقی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {employees.map((emp) => {
                const calc = calculateIranPayrollItem(emp);
                return (
                  <tr key={emp.id}>
                    <td className="py-2.5 px-2 font-mono font-bold">{emp.personnelCode}</td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold">{emp.fullName}</div>
                      <div className="text-[11px] text-light-on-surface-variant">{emp.department} · {emp.roleTitle}</div>
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(calc.grossPayIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(calc.employeeInsuranceIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(calc.employerInsuranceIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(calc.incomeTaxIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end font-bold text-success tabular-nums sensitive-money">
                      {formatMoney(calc.netPayIrr, currencyUnit)}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <button
                        type="button"
                        onClick={() => setPayslipEmp(emp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11px] font-semibold cursor-pointer whitespace-nowrap min-h-[32px]"
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">print</span>
                        چاپ فیش
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          {payslipEmp && (() => {
            const calc = calculateIranPayrollItem(payslipEmp);
            const totalDeductions = calc.employeeInsuranceIrr + calc.incomeTaxIrr;
            return (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
                role="dialog"
                aria-modal="true"
                onClick={() => setPayslipEmp(null)}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="print-sheet w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-dark-surface-container-low text-slate-900 dark:text-dark-on-surface border border-light-outline-variant p-5 sm:p-6 shadow-2xl space-y-4 text-[12px]"
                >
                  <div className="flex items-start justify-between border-b-2 border-slate-800 dark:border-dark-outline-variant pb-3">
                    <div>
                      <h2 className="font-title text-[16px] font-bold">فیش حقوق و دستمزد پرسنل</h2>
                      <p className="text-[11.5px] text-slate-600 dark:text-dark-on-surface-variant">{companyName}</p>
                    </div>
                    <div className="text-end font-mono text-[11px]">
                      <div>کد پرسنلی: <strong>{payslipEmp.personnelCode}</strong></div>
                      <div>کد ملی: {toPersianDigits(payslipEmp.nationalId)}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-dark-surface-container border border-slate-200 dark:border-dark-outline-variant text-[11.5px]">
                    <div><span className="text-slate-500">نام و نام خانوادگی:</span><div className="font-bold">{payslipEmp.fullName}</div></div>
                    <div><span className="text-slate-500">واحد سازمانی:</span><div className="font-bold">{payslipEmp.department}</div></div>
                    <div><span className="text-slate-500">سمت شغلی:</span><div className="font-bold">{payslipEmp.roleTitle}</div></div>
                    <div><span className="text-slate-500">تعداد اولاد:</span><div className="font-bold">{toPersianDigits(payslipEmp.childrenCount)} نفر</div></div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200 dark:border-dark-outline-variant overflow-hidden">
                      <div className="bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 font-bold text-emerald-800 dark:text-emerald-300 border-b border-slate-200 dark:border-dark-outline-variant">مزایا و پرداخت‌ها</div>
                      <div className="p-3 space-y-1.5 text-[11.5px]">
                        <div className="flex justify-between"><span>حقوق پایه ماهانه:</span><span className="tabular-nums font-mono">{formatMoney(payslipEmp.baseMonthlySalaryIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between"><span>حق مسکن:</span><span className="tabular-nums font-mono">{formatMoney(payslipEmp.housingAllowanceIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between"><span>بن خواروبار:</span><span className="tabular-nums font-mono">{formatMoney(payslipEmp.groceryBonusIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-dark-outline-variant font-bold">
                          <span>جمع ناخالص:</span><span className="tabular-nums font-mono">{formatMoney(calc.grossPayIrr, currencyUnit, false)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-dark-outline-variant overflow-hidden">
                      <div className="bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 font-bold text-rose-800 dark:text-rose-300 border-b border-slate-200 dark:border-dark-outline-variant">کسورات قانونی</div>
                      <div className="p-3 space-y-1.5 text-[11.5px]">
                        <div className="flex justify-between"><span>حق بیمه سهم کارمند (۷٪):</span><span className="tabular-nums font-mono">{formatMoney(calc.employeeInsuranceIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between"><span>مالیات حقوق:</span><span className="tabular-nums font-mono">{formatMoney(calc.incomeTaxIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between text-slate-500"><span>بیمه سهم کارفرما (اطلاعاتی ۲۳٪):</span><span className="tabular-nums font-mono">{formatMoney(calc.employerInsuranceIrr, currencyUnit, false)}</span></div>
                        <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-dark-outline-variant font-bold">
                          <span>جمع کسورات:</span><span className="tabular-nums font-mono">{formatMoney(totalDeductions, currencyUnit, false)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] font-bold text-emerald-900 dark:text-emerald-200">
                      <span>خالص قابل پرداخت به پرسنل:</span>
                      <span className="tabular-nums font-mono">{formatMoney(calc.netPayIrr, currencyUnit)}</span>
                    </div>
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                      به حروف: {numberToPersianWords(calc.netPayIrr, 'IRR')}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-6 pt-4 text-center text-[11px] text-slate-600 dark:text-dark-on-surface-variant">
                    <div className="border-t border-dashed border-slate-400 pt-2">امضاء و تایید واحد مالی / منابع انسانی</div>
                    <div className="border-t border-dashed border-slate-400 pt-2">امضاء دریافت‌کننده: {payslipEmp.fullName}</div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2 no-print">
                    <button
                      type="button"
                      onClick={() => setPayslipEmp(null)}
                      className="px-3.5 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer min-h-[36px]"
                    >
                      بستن
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-light-primary text-white font-bold cursor-pointer min-h-[36px]"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">print</span>
                      چاپ / ذخیره PDF
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </article>
      ) : (
        <div className="flex flex-col gap-4 text-[12px]">
          {/* Add / Edit Cost Center Form */}
          {(onAddCostCenter || onUpdateCostCenter) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!ccName.trim()) return;
                const budgetVal = Math.max(1_000_000, Number(ccBudget) || 0);
                if (editingCcId && onUpdateCostCenter) {
                  const existing = costCenters.find((x) => x.id === editingCcId);
                  if (existing) {
                    onUpdateCostCenter({
                      ...existing,
                      code: ccCode.trim() || existing.code,
                      name: ccName.trim(),
                      manager: ccManager.trim() || 'نامشخص',
                      monthlyBudgetIrr: budgetVal,
                      status: ccStatus,
                    });
                  }
                  setEditingCcId(null);
                } else if (onAddCostCenter) {
                  onAddCostCenter({
                    id: `cc-${Date.now()}`,
                    code: ccCode.trim() || `CC-${101 + costCenters.length}`,
                    name: ccName.trim(),
                    manager: ccManager.trim() || 'نامشخص',
                    monthlyBudgetIrr: budgetVal,
                    actualExpenseIrr: 0,
                    status: ccStatus,
                  });
                }
                setCcCode('');
                setCcName('');
                setCcManager('');
                setCcBudget('120000000');
                setCcStatus('فعال');
              }}
              className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant rounded-2xl p-4 glass-bento space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-title text-[14px] font-bold">
                  {editingCcId ? 'ویرایش مرکز هزینه' : '+ تعریف مرکز هزینه جدید'}
                </div>
                <span className="hidden sm:inline text-[10.5px] text-light-on-surface-variant">
                  <kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Tab</kbd> فیلد بعدی ·{' '}
                  <kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Enter</kbd> ثبت
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <input
                  type="text"
                  value={ccCode}
                  onChange={(e) => setCcCode(e.target.value)}
                  placeholder="کد (مثلاً CC-105)"
                  className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
                <input
                  type="text"
                  required
                  value={ccName}
                  onChange={(e) => setCcName(e.target.value)}
                  placeholder="نام مرکز هزینه..."
                  className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <input
                  type="text"
                  value={ccManager}
                  onChange={(e) => setCcManager(e.target.value)}
                  placeholder="نام مسئول"
                  className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <input
                  type="number"
                  min={1000000}
                  value={ccBudget}
                  onChange={(e) => setCcBudget(e.target.value)}
                  placeholder="بودجه ماهانه (ریال)"
                  className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
                <div className="flex items-center gap-1.5">
                  <select
                    value={ccStatus}
                    onChange={(e) => setCcStatus(e.target.value as CostCenterRecord['status'])}
                    className="flex-1 px-2 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="فعال">فعال</option>
                    <option value="بسته">بسته</option>
                  </select>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-light-primary text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {editingCcId ? 'ذخیره' : 'ثبت'}
                  </button>
                  {editingCcId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCcId(null);
                        setCcCode('');
                        setCcName('');
                        setCcManager('');
                      }}
                      className="px-2.5 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container cursor-pointer"
                    >
                      لغو
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}

          {/* Live Cost Center Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {costCenters.map((cc) => {
              const live = liveCostActuals[cc.id] ?? {
                liveExpenseIrr: cc.actualExpenseIrr,
                journalCount: 0,
                variancePct: Math.round(((cc.actualExpenseIrr - Math.max(1, cc.monthlyBudgetIrr)) / Math.max(1, cc.monthlyBudgetIrr)) * 100),
              };
              const pct = Math.min(130, Math.round((live.liveExpenseIrr / Math.max(1, cc.monthlyBudgetIrr)) * 100));
              const over = live.liveExpenseIrr > cc.monthlyBudgetIrr;
              return (
                <article
                  key={cc.id}
                  className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento space-y-2.5 text-[12px]"
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-light-on-surface-variant">
                        <span className="font-mono">{cc.code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{cc.status}</span>
                        <span aria-hidden="true">·</span>
                        <span>{toPersianDigits(live.journalCount)} سند متصل</span>
                      </div>
                      <h2 className="font-bold text-[14px] truncate">{cc.name}</h2>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        over
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {toPersianDigits(pct)}٪ مصرف {live.variancePct > 0 ? `(+${toPersianDigits(live.variancePct)}٪)` : ''}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${over ? 'bg-light-primary' : 'bg-success'}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between items-center gap-1.5 text-[11px] text-light-on-surface-variant">
                    <span>مسئول: {cc.manager}</span>
                    <span className="sensitive-money tabular-nums">
                      عملکرد زنده: {formatMoney(live.liveExpenseIrr, currencyUnit, false)} / بودجه: {formatMoney(cc.monthlyBudgetIrr, currencyUnit, false)}
                    </span>
                  </div>
                  {(onUpdateCostCenter || onDeleteCostCenter) && (
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      {onUpdateCostCenter && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCostCenter({
                                ...cc,
                                status: cc.status === 'فعال' ? 'بسته' : 'فعال',
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                          >
                            {cc.status === 'فعال' ? 'بستن مرکز' : 'فعال‌سازی'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCcId(cc.id);
                              setCcCode(cc.code);
                              setCcName(cc.name);
                              setCcManager(cc.manager);
                              setCcBudget(String(cc.monthlyBudgetIrr));
                              setCcStatus(cc.status);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-light-tertiary/12 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer"
                          >
                            ویرایش
                          </button>
                        </>
                      )}
                      {onDeleteCostCenter && (
                        <button
                          type="button"
                          onClick={() => onDeleteCostCenter(cc.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
