import React, { useMemo, useState } from 'react';
import { formatMoney, matchesSearchQuery, toPersianDigits } from '../data/accountingData';
import { calculateIranPayrollItem, runEnterpriseAuditChecks } from '../data/enterpriseEngines';
import {
  AccountNode,
  ChequeItem,
  CostCenterRecord,
  CurrencyUnit,
  EmployeeRecord,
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
  cheques: ChequeItem[];
  parties: PartyRecord[];
  employees: EmployeeRecord[];
  onAddEmployee: (emp: EmployeeRecord) => void;
  onPostPayrollRun?: () => void;
  costCenters: CostCenterRecord[];
  importDossiers: ImportDossier[];
  onAddImportDossier: (dossier: ImportDossier) => void;
  subcontractJobs: SubcontractJob[];
  currencyUnit: CurrencyUnit;
  onRenumberJournals: () => void;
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
  cheques,
  parties,
  employees,
  onAddEmployee,
  onPostPayrollRun,
  costCenters,
  importDossiers,
  onAddImportDossier,
  subcontractJobs,
  currencyUnit,
  onRenumberJournals,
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

  // Corporate tabs
  const [corpTab, setCorpTab] = useState<'payroll' | 'cost_centers'>('payroll');
  const [empName, setEmpName] = useState('');
  const [empSalary, setEmpSalary] = useState('240000000');

  const auditChecks = useMemo(
    () => runEnterpriseAuditChecks({ journals, invoices, inventory, cheques, parties }),
    [journals, invoices, inventory, cheques, parties]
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
          <div className="overflow-x-auto">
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
    const passCount = auditChecks.filter((c) => c.status === 'pass').length;
    return (
      <div className="flex flex-col gap-3.5">
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">مرکز حسابرسی هوشمند و کنترل داخلی (Audit)</h1>
            <p className="text-[12px] text-light-on-surface-variant">
              {toPersianDigits(passCount)} کنترل از {toPersianDigits(auditChecks.length)} مورد در وضعیت سبز و بدون مغایرت است
            </p>
          </div>
          <button
            type="button"
            onClick={onRenumberJournals}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">format_list_numbered</span>
            مرتب‌سازی و شماره‌گذاری مجدد اسناد
          </button>
        </article>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {auditChecks.map((chk) => (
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
                    chk.status === 'pass'
                      ? 'bg-success-container text-on-success-container'
                      : chk.status === 'error'
                      ? 'bg-light-error-container text-light-on-error-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {chk.status === 'pass' ? 'سالم' : `${toPersianDigits(chk.count)} مورد`}
                </span>
              </div>
              <p className="text-light-on-surface-variant">{chk.details}</p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigateTab(chk.targetTab)}
                  className="px-3 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold hover:border-light-primary cursor-pointer"
                >
                  بررسی و رفع در ماژول مربوطه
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
          <h1 className="font-title text-[16px] font-bold">بازرگانی خارجی، پرونده کوتاژ گمرکی و برون‌سپاری کارمزدی</h1>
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
              className="sm:col-span-2 lg:col-span-1 px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
            >
              ثبت پرونده واردات
            </button>
          </div>
        </article>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento">
            <h2 className="font-title text-[14px] font-bold mb-2">پرونده‌های کوتاژ و ترخیص گمرک</h2>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کوتاژ</th>
                  <th className="py-2 px-2">تامین‌کننده / شرح</th>
                  <th className="py-2 px-2 text-end">مبلغ ارزی</th>
                  <th className="py-2 px-2 text-end">حقوق گمرکی</th>
                  <th className="py-2 px-2 text-center">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {importDossiers.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 px-2 font-mono font-bold">{d.cotageNumber}</td>
                    <td className="py-2 px-2">
                      <div className="font-semibold">{d.supplierName}</div>
                      <div className="text-[11px] text-light-on-surface-variant">{d.goodsDescription}</div>
                    </td>
                    <td className="py-2 px-2 text-end font-mono" dir="ltr">
                      {d.foreignTotal.toLocaleString()} {d.currencyCode}
                    </td>
                    <td className="py-2 px-2 text-end sensitive-money">
                      {formatMoney(d.customsDutyIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container text-[11px] font-semibold">
                        {d.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </article>

          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento">
            <h2 className="font-title text-[14px] font-bold mb-2">سفارش‌های تولید کارمزدی (رنگرزی / بافندگی)</h2>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کد سفارش</th>
                  <th className="py-2 px-2">پیمانکار / فرایند</th>
                  <th className="py-2 px-2 text-end">وزن ورودی/خروجی</th>
                  <th className="py-2 px-2 text-end">جمع کارمزد</th>
                  <th className="py-2 px-2 text-center">وضعیت</th>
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
                      <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-semibold">
                        {j.status}
                      </span>
                    </td>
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
              className="px-3.5 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
            >
              + افزودن پرسنل
            </button>
            {onPostPayrollRun && (
              <button
                type="button"
                onClick={onPostPayrollRun}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
              >
                صدور سند اتوماتیک لیست حقوق
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">کد</th>
                <th className="py-2 px-2">نام پرسنل / واحد</th>
                <th className="py-2 px-2 text-end">حقوق و مزایا ناخالص</th>
                <th className="py-2 px-2 text-end">بیمه ۷٪ کارمند</th>
                <th className="py-2 px-2 text-end">بیمه ۲۳٪ کارفرما</th>
                <th className="py-2 px-2 text-end">مالیات حقوق</th>
                <th className="py-2 px-2 text-end">خالص پرداختی</th>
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
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </article>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {costCenters.map((cc) => {
            const pct = Math.min(130, Math.round((cc.actualExpenseIrr / cc.monthlyBudgetIrr) * 100));
            const over = cc.actualExpenseIrr > cc.monthlyBudgetIrr;
            return (
              <article key={cc.id} className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento space-y-2 text-[12px]">
                <div className="flex justify-between items-center">
                  <div>
                    <span className="font-mono text-[11px] text-light-on-surface-variant">{cc.code}</span>
                    <h2 className="font-bold text-[14px]">{cc.name}</h2>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${over ? 'bg-light-error-container text-light-on-error-container' : 'bg-success-container text-on-success-container'}`}>
                    {toPersianDigits(pct)}٪ مصرف بودجه
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                  <div className={`h-full rounded-full ${over ? 'bg-light-primary' : 'bg-success'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
                <div className="flex justify-between text-[11px] text-light-on-surface-variant">
                  <span>مسئول: {cc.manager}</span>
                  <span className="sensitive-money">
                    عملکرد: {formatMoney(cc.actualExpenseIrr, currencyUnit, false)} / بودجه: {formatMoney(cc.monthlyBudgetIrr, currencyUnit, false)}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
