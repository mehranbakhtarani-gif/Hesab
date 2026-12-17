import React, { useEffect, useState } from 'react';
import { formatMillionsLtr, formatRial } from '../data/accountingData';
import { FixedAsset, JournalEntry } from '../types';
import { reconcileFixedAssetDocuments, reconcileFixedAssetLedger, type FixedAssetAccountMapping } from '../data/workspaceRepository';
import { reconcileFixedAssetDepreciation } from '../data/fixedAssetDepreciationReconciliation';

interface AssetsWorkspaceProps {
  assets: FixedAsset[];
  journals: JournalEntry[];
  depreciationPosted: boolean;
  onPostAssetDepreciationPeriod: (period: string) => void;
  onReverseAssetDepreciation: () => void;
  onUpdateAssetDepreciationTerms: (input: { assetId: string; acquisitionDate: string; usefulLifeMonths: number; salvageValue: number }) => void;
  onAcquireFixedAsset: (input: { asset: FixedAsset; date: string; creditAccountCode: string; creditAccountTitle: string }) => void;
  onDisposeFixedAsset: (input: { assetId: string; date: string; proceeds: number; debitAccountCode: string; debitAccountTitle: string }) => void;
  fixedAssetAccountMapping: FixedAssetAccountMapping;
  onUpdateFixedAssetAccountMapping: (mapping: FixedAssetAccountMapping) => void;
  triggerLoad: (cb?: () => void) => void;
  highlightedId?: string;
  initialAssetFilter?: 'all' | 'machinery' | 'fleet' | 'it';
}

export const AssetsWorkspace: React.FC<AssetsWorkspaceProps> = ({
  assets,
  journals,
  depreciationPosted,
  onPostAssetDepreciationPeriod,
  onReverseAssetDepreciation,
  onUpdateAssetDepreciationTerms,
  onAcquireFixedAsset,
  onDisposeFixedAsset,
  fixedAssetAccountMapping,
  onUpdateFixedAssetAccountMapping,
  triggerLoad,
  highlightedId,
  initialAssetFilter = 'all',
}) => {
  const [assetFilter, setAssetFilter] = useState<'all' | 'machinery' | 'fleet' | 'it'>(
    initialAssetFilter
  );

  useEffect(() => {
    setAssetFilter(initialAssetFilter);
  }, [initialAssetFilter]);
  const [mobileView, setMobileView] = useState<'all' | 'summary' | 'table'>('all');
  const [depModalOpen, setDepModalOpen] = useState(false);
  const [depreciationPeriod, setDepreciationPeriod] = useState('۱۴۰۵/۰۹');
  const [termsAsset, setTermsAsset] = useState<FixedAsset | null>(null);
  const [termsDate, setTermsDate] = useState('۱۴۰۵/۰۱/۰۱');
  const [termsLife, setTermsLife] = useState('۶۰');
  const [termsSalvage, setTermsSalvage] = useState('۰');
  const [acquisitionOpen, setAcquisitionOpen] = useState(false);
  const [accountMappingOpen, setAccountMappingOpen] = useState(false);
  const [mappingDraft, setMappingDraft] = useState<FixedAssetAccountMapping>(fixedAssetAccountMapping);
  const [disposalAsset, setDisposalAsset] = useState<FixedAsset | null>(null);
  useEffect(() => { setMappingDraft(fixedAssetAccountMapping); }, [fixedAssetAccountMapping]);
  const [newAssetTag, setNewAssetTag] = useState('');
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetCategory, setNewAssetCategory] = useState<FixedAsset['category']>('machinery');
  const [newAssetCost, setNewAssetCost] = useState('');
  const [newAssetDate, setNewAssetDate] = useState('۱۴۰۵/۰۱/۰۱');
  const [newAssetLife, setNewAssetLife] = useState('۶۰');
  const [newAssetSalvage, setNewAssetSalvage] = useState('۰');
  const [acquisitionCreditCode, setAcquisitionCreditCode] = useState('۱۰۲۰۱');
  const [acquisitionCreditTitle, setAcquisitionCreditTitle] = useState('بانک ملت جاری مرکزی');
  const [disposalDate, setDisposalDate] = useState('۱۴۰۵/۰۱/۰۱');
  const [disposalProceeds, setDisposalProceeds] = useState('');
  const [disposalDebitCode, setDisposalDebitCode] = useState('۱۰۲۰۱');
  const [disposalDebitTitle, setDisposalDebitTitle] = useState('بانک ملت جاری مرکزی');
  const parseAmount = (value: string) => {
    const ascii = value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[،,\s]/g, '');
    return Number(ascii);
  };

  const documentReconciliation = reconcileFixedAssetDocuments(assets, journals, fixedAssetAccountMapping);
  const reconciliationRows = reconcileFixedAssetLedger(assets, journals, fixedAssetAccountMapping);
  const reconciliationHasDifferences = reconciliationRows.some((row) => row.difference !== 0);
  const depreciationReconciliation = reconcileFixedAssetDepreciation(assets, journals, fixedAssetAccountMapping);

  const visibleAssets =
    assetFilter === 'all' ? assets : assets.filter((a) => a.category === assetFilter);

  const totalCost = assets.reduce((sum, asset) => sum + Math.max(0, asset.cost || 0), 0);
  const accumulatedDep = assets.reduce((sum, asset) => {
    const recorded = asset.accumulatedDepreciation ?? Math.max(0, asset.cost - asset.nbv);
    return sum + Math.max(0, recorded);
  }, 0);
  const nbvTotal = assets.reduce((sum, asset) => sum + Math.max(0, asset.nbv || 0), 0);
  const activeAssetCount = assets.filter((asset) => !asset.disposedAt && asset.statusLabel !== 'واگذار شده').length;
  const nbvPct = totalCost > 0 ? ((nbvTotal / totalCost) * 100).toLocaleString('fa-IR', { maximumFractionDigits: 1 }) + '٪' : '—';
  const categoryBreakdown = [
    { id: 'fleet', label: 'ناوگان حمل و لجستیک', value: assets.filter((asset) => asset.category === 'fleet').reduce((sum, asset) => sum + Math.max(0, asset.cost || 0), 0), tone: 'bg-primary' },
    { id: 'machinery', label: 'ماشین‌آلات و تجهیزات انبار', value: assets.filter((asset) => asset.category === 'machinery').reduce((sum, asset) => sum + Math.max(0, asset.cost || 0), 0), tone: 'bg-tertiary' },
    { id: 'it', label: 'تجهیزات IT و اداری', value: assets.filter((asset) => asset.category === 'it').reduce((sum, asset) => sum + Math.max(0, asset.cost || 0), 0), tone: 'bg-warning' },
  ];
  const categoryTotal = categoryBreakdown.reduce((sum, item) => sum + item.value, 0);

  return (
    <>
      <div className="flex flex-col gap-gutter-md flex-1">
        {/* Mobile Compact View-Mode Switcher */}
        <div className="flex lg:hidden items-center justify-between gap-gutter-xs">
          <h1 className="font-title text-title-md text-on-surface">مدیریت دارایی‌ها</h1>
          <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-surface-container-low border border-outline-variant">
            {[
              { id: 'all', label: 'همه' },
              { id: 'summary', label: 'خلاصه' },
              { id: 'table', label: 'دفتر اموال' },
            ].map((v) => {
              const active = mobileView === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => triggerLoad(() => setMobileView(v.id as typeof mobileView))}
                  className={`px-gutter-sm py-1 rounded-full cursor-pointer transition-colors ${
                    active ? 'bg-primary text-on-primary' : 'text-on-surface'
                  }`}
                >
                  <span className="font-label text-label-sm">{v.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mobile Fixed Assets KPI Card */}
        {(mobileView === 'all' || mobileView === 'summary') && (
          <article className="lg:hidden bento-reveal bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-gutter-sm glass-bento">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-on-surface">ارزش دفتری و استهلاک</h2>
              {!depreciationPosted ? (
                <button
                  type="button"
                  onClick={() => setDepModalOpen(true)}
                  className="px-gutter-sm py-1 rounded-md bg-primary text-on-primary font-label text-label-sm cursor-pointer"
                >
                  صدور استهلاک
                </button>
              ) : (
                <span className="inline-flex px-gutter-sm py-0.5 rounded-sm bg-success-container text-on-success-container font-label text-label-sm">
                  ثبت قطعی شد
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-on-surface">ارزش دفتری خالص</span>
                <span className="font-headline text-headline-lg text-positive-text tabular-nums" dir="ltr">
                  {formatMillionsLtr(nbvTotal)}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-on-surface">استهلاک انباشته</span>
                <span className="font-headline text-headline-lg text-primary tabular-nums" dir="ltr">
                  {formatMillionsLtr(accumulatedDep)}
                </span>
              </div>
            </div>
          </article>
        )}

        {/* Desktop Top Asset KPI Strip */}
        <section className="hidden lg:grid grid-cols-3 gap-gutter-md items-stretch">
          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">بهای تمام‌شده دارایی‌های ثابت</span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-on-surface tabular-nums" dir="ltr">
                  {formatMillionsLtr(totalCost)}
                </span>
                <span className="font-label text-label-sm text-on-surface">ریال</span>
              </div>
              <span className="font-label text-label-sm text-on-surface">{activeAssetCount.toLocaleString('fa-IR')} پلاک فعال در دفتر اموال</span>
            </div>
            <span className="w-11 h-11 rounded-md bg-surface-container-lowest/90 border border-outline-variant flex items-center justify-center text-tertiary">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                domain
              </span>
            </span>
          </article>

          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">استهلاک انباشته (GL-15900)</span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-primary tabular-nums" dir="ltr">
                  {formatMillionsLtr(accumulatedDep)}
                </span>
                <span className="font-label text-label-sm text-on-surface">ریال</span>
              </div>
              <span className="font-label text-label-sm text-on-surface">
                {`${assets.filter((asset) => asset.usefulLifeMonths && asset.acquisitionDate && !asset.disposedAt).length.toLocaleString('fa-IR')} دارایی دارای برنامه استهلاک`}
              </span>
            </div>
            <span className="w-11 h-11 rounded-md bg-surface-container-lowest/90 border border-outline-variant flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                trending_down
              </span>
            </span>
          </article>

          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">ارزش دفتری خالص (NBV)</span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-positive-text tabular-nums" dir="ltr">
                  {formatMillionsLtr(nbvTotal)}
                </span>
                <span className="font-label text-label-sm text-on-surface">ریال</span>
              </div>
              <span className="font-label text-label-sm text-positive-text">
                {nbvPct} نسبت ارزش دفتری به بهای تمام‌شده
              </span>
            </div>
            <svg className="w-20 h-11 text-tertiary shrink-0" viewBox="0 0 80 44" fill="none" aria-hidden="true">
              <path d="M4 10L24 14L44 20L60 28L75 34V40H4V10Z" fill="currentColor" fillOpacity="0.14" />
              <path
                d="M4 10L24 14L44 20L60 28L75 34"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="75" cy="34" r="3" fill="currentColor" />
            </svg>
          </article>
        </section>

        <section className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-md text-on-surface">تطبیق دفتر اموال با دفتر کل</h2>
              <p className="font-body text-body-sm text-on-surface-variant">مقایسه مانده دارایی‌های فعال و استهلاک انباشته با اسناد قطعی دفتر کل؛ اسناد پیش‌نویس در محاسبه لحاظ نمی‌شوند.</p>
            </div>
            <span className={`px-gutter-sm py-1 rounded-md font-label text-label-sm ${reconciliationHasDifferences ? 'bg-error-container text-on-error-container' : 'bg-success-container text-on-success-container'}`}>
              {reconciliationHasDifferences ? 'دارای مغایرت' : 'بدون مغایرت'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right min-w-[640px]">
              <thead><tr className="border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                <th className="py-2 px-2">سرفصل دفتر کل</th><th className="py-2 px-2">مانده دفتر اموال</th><th className="py-2 px-2">مانده دفتر کل</th><th className="py-2 px-2">اختلاف (دفتر کل − دفتر اموال)</th><th className="py-2 px-2">وضعیت</th>
              </tr></thead>
              <tbody>
                {reconciliationRows.map((row) => (
                  <tr key={row.key} className="border-b border-outline-variant/60 font-body text-body-sm text-on-surface">
                    <td className="py-2 px-2"><div>{row.label}</div><div className="text-on-surface-variant text-xs" dir="ltr">{row.accountCode}</div></td>
                    <td className="py-2 px-2 tabular-nums" dir="ltr">{formatMillionsLtr(row.subledgerBalance)}</td>
                    <td className="py-2 px-2 tabular-nums" dir="ltr">{formatMillionsLtr(row.ledgerBalance)}</td>
                    <td className={`py-2 px-2 tabular-nums ${row.difference === 0 ? 'text-positive-text' : 'text-error'}`} dir="ltr">{row.difference > 0 ? '+' : ''}{formatMillionsLtr(row.difference)}</td>
                    <td className="py-2 px-2">{row.difference === 0 ? <span className="text-positive-text">تطبیق</span> : <span className="text-error">نیازمند بررسی</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="font-body text-body-xs text-on-surface-variant">مبنای محاسبه: بهای تمام‌شده و استهلاک انباشته دارایی‌های واگذار‌نشده در برابر خالص گردش بدهکار/بستانکار اسناد قطعی. حساب‌های دارای کدینگ اشتباه یا ثبت‌های دستی خارج از دفتر اموال می‌توانند مغایرت ایجاد کنند.</p>
        </section>

        <section className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-md text-on-surface">کنترل اسناد چرخه عمر دارایی</h2>
              <p className="font-body text-body-sm text-on-surface-variant">سند تحصیل و واگذاری هر دارایی با شناسه عملیاتی آن کنترل می‌شود؛ ثبت‌های دفتر کل که به چرخه ثبت‌شده دارایی متصل نیستند جداگانه فهرست می‌شوند.</p>
            </div>
            <span className="font-label text-label-sm text-on-surface-variant">{documentReconciliation.checks.filter((item) => item.acquisitionStatus === 'matched' && (item.disposalStatus === 'not_disposed' || item.disposalStatus === 'matched')).length} از {documentReconciliation.checks.length} چرخه بدون مغایرت سندی</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right min-w-[620px]">
              <thead><tr className="border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                <th className="py-2 px-2">دارایی / پلاک</th><th className="py-2 px-2">سند تحصیل</th><th className="py-2 px-2">سند واگذاری</th>
              </tr></thead>
              <tbody>
                {documentReconciliation.checks.map((item) => (
                  <tr key={item.assetId} className="border-b border-outline-variant/60 font-body text-body-sm text-on-surface">
                    <td className="py-2 px-2"><div>{item.name}</div><div className="text-on-surface-variant text-xs" dir="ltr">{item.tag}</div></td>
                    <td className="py-2 px-2">{item.acquisitionStatus === 'matched' ? <span className="text-positive-text">منطبق</span> : item.acquisitionStatus === 'missing' ? <span className="text-error">سند پیدا نشد</span> : <span className="text-error">مبلغ/حساب نامنطبق</span>}</td>
                    <td className="py-2 px-2">{item.disposalStatus === 'not_disposed' ? <span className="text-on-surface-variant">—</span> : item.disposalStatus === 'matched' ? <span className="text-positive-text">منطبق</span> : item.disposalStatus === 'missing' ? <span className="text-error">سند پیدا نشد</span> : <span className="text-error">مبلغ/حساب نامنطبق</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rounded-md border border-outline-variant p-gutter-sm flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-on-surface">گردش‌های دفتر کل بدون پیوند به سند چرخه عمر دارایی</span>
              <span className="font-label text-label-sm text-on-surface-variant">{documentReconciliation.unlinkedLedgerLines.length} ردیف</span>
            </div>
            {documentReconciliation.unlinkedLedgerLines.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-variant">ردیف ثبت‌نشده یا دستی در حساب‌های کنترلی دارایی شناسایی نشد.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right min-w-[520px]">
                  <thead><tr className="text-on-surface-variant font-label text-label-xs"><th className="py-1 px-2">شناسه سند</th><th className="py-1 px-2">شرح</th><th className="py-1 px-2">کد حساب</th><th className="py-1 px-2">مبلغ</th></tr></thead>
                  <tbody>{documentReconciliation.unlinkedLedgerLines.map((line, index) => (
                    <tr key={line.journalId + line.accountCode + index} className="border-t border-outline-variant/60 font-body text-body-xs text-on-surface">
                      <td className="py-2 px-2" dir="ltr">{line.journalId}</td><td className="py-2 px-2">{line.journalDescription}</td><td className="py-2 px-2" dir="ltr">{line.accountCode}</td><td className="py-2 px-2" dir="ltr">{line.side === 'BD' ? '+' : '-'}{formatMillionsLtr(line.amount)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
          <p className="font-body text-body-xs text-on-surface-variant">این کنترل، شناسه و مبلغ سرفصل دارایی در سند تحصیل/واگذاری را بررسی می‌کند. اسناد افتتاحیه، اصلاحی یا ثبت‌های دستی بدون پیوند خودکار به‌عنوان گردش نیازمند بررسی نشان داده می‌شوند؛ این وضعیت به‌تنهایی به معنی اشتباه بودن ثبت نیست.</p>
        </section>

        <section className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-md text-on-surface">کنترل دوره‌ای استهلاک</h2>
              <p className="font-body text-body-sm text-on-surface-variant">تطبیق استهلاک انباشته دارایی‌های فعال با دفتر کل و کنترل سند برگشت هر دوره.</p>
            </div>
            <span className={`px-gutter-sm py-1 rounded-md font-label text-label-sm ${depreciationReconciliation.difference === 0 && depreciationReconciliation.periods.every((period) => period.status !== 'invalid_reversal') && depreciationReconciliation.orphanReversals.length === 0 ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'}`}>
              {depreciationReconciliation.difference === 0 && depreciationReconciliation.periods.every((period) => period.status !== 'invalid_reversal') && depreciationReconciliation.orphanReversals.length === 0 ? 'بدون مغایرت' : 'نیازمند بررسی'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <div className="rounded-md border border-outline-variant p-gutter-sm"><div className="font-label text-label-xs text-on-surface-variant">دفتر اموال</div><div className="font-title text-title-md tabular-nums" dir="ltr">{formatMillionsLtr(depreciationReconciliation.subledgerAccumulated)}</div></div>
            <div className="rounded-md border border-outline-variant p-gutter-sm"><div className="font-label text-label-xs text-on-surface-variant">دفتر کل</div><div className="font-title text-title-md tabular-nums" dir="ltr">{formatMillionsLtr(depreciationReconciliation.ledgerAccumulated)}</div></div>
            <div className="rounded-md border border-outline-variant p-gutter-sm"><div className="font-label text-label-xs text-on-surface-variant">اختلاف</div><div className={`font-title text-title-md tabular-nums ${depreciationReconciliation.difference === 0 ? 'text-positive-text' : 'text-error'}`} dir="ltr">{depreciationReconciliation.difference > 0 ? '+' : ''}{formatMillionsLtr(depreciationReconciliation.difference)}</div></div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right min-w-[560px]">
              <thead><tr className="border-b border-outline-variant text-on-surface-variant font-label text-label-sm"><th className="py-2 px-2">دوره</th><th className="py-2 px-2">سند استهلاک</th><th className="py-2 px-2">مبلغ استهلاک انباشته</th><th className="py-2 px-2">وضعیت برگشت</th></tr></thead>
              <tbody>{depreciationReconciliation.periods.map((period) => (
                <tr key={period.period} className="border-b border-outline-variant/60 font-body text-body-sm text-on-surface">
                  <td className="py-2 px-2" dir="ltr">{period.period}</td><td className="py-2 px-2" dir="ltr">{period.journalId}</td><td className="py-2 px-2 tabular-nums" dir="ltr">{formatMillionsLtr(period.amount)}</td>
                  <td className="py-2 px-2">{period.status === 'reversed' ? <span className="text-on-surface-variant">برگشت ثبت‌شده و منطبق</span> : period.status === 'invalid_reversal' ? <span className="text-error">سند برگشت نامنطبق</span> : <span className="text-positive-text">بدون برگشت</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {depreciationReconciliation.orphanReversals.length > 0 && <p className="font-body text-body-sm text-error">سندهای برگشتی بدون سند اصلی: {depreciationReconciliation.orphanReversals.join('، ')}</p>}
          {depreciationReconciliation.unsupportedLines > 0 && <p className="font-body text-body-sm text-error">{depreciationReconciliation.unsupportedLines} ردیف با مبلغ غیرقابل‌خواندن از محاسبه کنار گذاشته شد.</p>}
          <p className="font-body text-body-xs text-on-surface-variant">اسناد قطعی و کد حساب استهلاک انباشته مبنای گزارش‌اند. «بدون برگشت» به معنی خطا نیست؛ فقط نشان می‌دهد سند دوره برگشت نخورده است. گزارش به‌تنهایی جایگزین تطبیق تفصیلی هر سطر با دفتر کل نیست.</p>
        </section>

        {/* Main 12-Col Bento Grid */}
        {(mobileView === 'all' || mobileView === 'table') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md flex-1 items-stretch">
            {/* Asset Registry Table (8 cols) */}
            <section className="lg:col-span-8 flex flex-col">
              <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-sm lg:gap-gutter-md glass-bento">
                <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <h2 className="hidden lg:block font-title text-title-md text-on-surface">
                    دفتر اموال و دارایی‌های ثابت
                  </h2>
                  <h2 className="lg:hidden font-title text-title-md text-on-surface">
                    دفتر اموال
                  </h2>
                  <div className="flex items-center gap-gutter-xs flex-wrap">
                    <button type="button" onClick={() => { setMappingDraft(fixedAssetAccountMapping); setAccountMappingOpen(true); }} className="px-gutter-sm py-1 rounded-md border border-outline-variant text-primary font-label text-label-sm">کدینگ حساب‌ها</button>
                    <button type="button" onClick={() => setAcquisitionOpen(true)} className="px-gutter-sm py-1 rounded-md bg-primary text-on-primary font-label text-label-sm">تحصیل دارایی</button>
                    <button type="button" onClick={() => setDisposalAsset(assets.find((asset) => !asset.disposedAt && asset.statusLabel !== 'واگذار شده') ?? null)} disabled={!assets.some((asset) => !asset.disposedAt && asset.statusLabel !== 'واگذار شده')} className="px-gutter-sm py-1 rounded-md border border-outline-variant text-primary font-label text-label-sm disabled:opacity-40">واگذاری دارایی</button>
                    {[
                      { id: 'all', desktopLabel: 'همه', mobileLabel: 'همه', desktopOnly: false },
                      { id: 'machinery', desktopLabel: 'ماشین‌آلات', mobileLabel: 'ماشین‌آلات', desktopOnly: false },
                      { id: 'fleet', desktopLabel: 'ناوگان حمل', mobileLabel: 'ناوگان', desktopOnly: false },
                      { id: 'it', desktopLabel: 'تجهیزات IT', mobileLabel: 'تجهیزات IT', desktopOnly: true },
                    ].map((tab) => {
                      const active = assetFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() =>
                            triggerLoad(() => setAssetFilter(tab.id as typeof assetFilter))
                          }
                          className={`${
                            tab.desktopOnly ? 'hidden lg:inline-flex' : 'inline-flex'
                          } px-gutter-sm lg:px-gutter-md py-1 rounded-full cursor-pointer transition-colors ${
                            active
                              ? 'bg-primary text-on-primary shadow-sm'
                              : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                          }`}
                        >
                          <span className="hidden lg:inline font-label text-label-sm">{tab.desktopLabel}</span>
                          <span className="lg:hidden font-label text-label-sm">{tab.mobileLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </header>

                {/* Desktop Table */}
                <div className="hidden lg:block bg-surface-container-lowest/95 rounded-md border border-outline-variant overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant bg-surface-container-low">
                        <th scope="col" className="px-gutter-md py-gutter-sm">
                          <span className="font-label text-label-sm text-on-surface-variant">پلاک دارایی</span>
                        </th>
                        <th scope="col" className="px-gutter-md py-gutter-sm">
                          <span className="font-label text-label-sm text-on-surface-variant">شرح دارایی</span>
                        </th>
                        <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-label text-label-sm text-on-surface-variant">بهای تمام‌شده</span>
                        </th>
                        <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-label text-label-sm text-on-surface-variant">ارزش دفتری خالص</span>
                        </th>
                        <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-label text-label-sm text-on-surface-variant">وضعیت</span>
                        </th>
                        <th scope="col" className="px-gutter-sm py-gutter-sm text-end">
                          <span className="font-label text-label-sm text-on-surface-variant">برنامه استهلاک</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {visibleAssets.map((asset) => (
                        <tr
                          key={asset.id}
                          className={`transition-colors ${
                            highlightedId === asset.id
                              ? 'bg-primary/10'
                              : 'hover:bg-surface-container-low'
                          }`}
                        >
                          <td className="px-gutter-md py-gutter-sm">
                            <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                              {asset.tag}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <span className="font-body text-body-sm text-on-surface">{asset.name}</span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            <span className="font-body text-body-sm text-on-surface tabular-nums">
                              {formatRial(asset.cost)}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            <span className="font-title text-title-sm text-on-surface tabular-nums">
                              {formatRial(asset.nbv)}
                            </span>
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-end">
                            <span
                              className={`inline-flex px-gutter-sm py-0.5 rounded-sm ${
                                asset.statusTone === 'success'
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-warning-container text-on-warning-container'
                              }`}
                            >
                              <span className="font-label text-label-sm">{asset.statusLabel}</span>
                            </span>
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-end">
                            <button type="button" onClick={() => {
                              setTermsAsset(asset);
                              setTermsDate(asset.acquisitionDate ?? '۱۴۰۵/۰۱/۰۱');
                              setTermsLife(String(asset.usefulLifeMonths ?? 60));
                              setTermsSalvage(String(asset.salvageValue ?? 0));
                            }} disabled={Boolean(asset.disposedAt)} className="px-gutter-sm py-1 rounded-md border border-outline-variant text-primary font-label text-label-sm disabled:opacity-40">
                              {asset.usefulLifeMonths ? 'ویرایش' : 'تکمیل'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Asset Cards */}
                <div className="lg:hidden flex flex-col gap-gutter-xs">
                  {visibleAssets.map((asset, idx) => (
                    <div
                      key={asset.id}
                      className={`${
                        idx >= 2 && assetFilter === 'all' ? 'hidden' : 'flex'
                      } rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-sm items-center justify-between glass-bento-inner`}
                    >
                      <div className="flex flex-col">
                        <span className="font-title text-title-sm text-on-surface">{asset.name}</span>
                        <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                          {asset.tag}
                        </span>
                      </div>
                      <div className="flex flex-col items-end gap-0.5">
                        <span className="font-title text-title-sm text-on-surface tabular-nums" dir="ltr">
                          {formatMillionsLtr(asset.nbv)}
                        </span>
                        <span
                          className={`inline-flex px-gutter-sm py-0.5 rounded-sm ${
                            asset.statusTone === 'success'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          <span className="font-label text-label-sm">{asset.statusLabel}</span>
                        </span>
                        <button type="button" onClick={() => {
                          setTermsAsset(asset);
                          setTermsDate(asset.acquisitionDate ?? '۱۴۰۵/۰۱/۰۱');
                          setTermsLife(String(asset.usefulLifeMonths ?? 60));
                          setTermsSalvage(String(asset.salvageValue ?? 0));
                        }} disabled={Boolean(asset.disposedAt)} className="mt-1 px-gutter-sm py-1 rounded-md border border-outline-variant text-primary font-label text-label-sm disabled:opacity-40">
                          {asset.usefulLifeMonths ? 'ویرایش برنامه' : 'تکمیل برنامه استهلاک'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            </section>

            {/* Asset Category Breakdown Sidebar (4 cols) */}
            <section className="hidden lg:flex lg:col-span-4 flex-col">
              <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md glass-bento">
                <header className="flex items-center justify-between">
                  <h2 className="font-title text-title-md text-on-surface">توزیع سرفصل دارایی‌ها</h2>
                  <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                    pie_chart
                  </span>
                </header>

                <div className="flex flex-col gap-gutter-md">
                  {categoryBreakdown.map((item) => {
                    const percent = categoryTotal > 0 ? (item.value / categoryTotal) * 100 : 0;
                    return (
                      <div key={item.id} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-body text-body-sm text-on-surface">{item.label}</span>
                          <span className="font-label text-label-sm text-on-surface tabular-nums">{percent.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                          <div className={`h-full rounded-full progress-fill ${item.tone}`} style={{ width: `${percent}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-md flex items-center justify-between gap-2 glass-bento-inner">
                  <span className="font-body text-body-sm text-on-surface">
                    {depreciationPosted
                      ? 'سند استهلاک آذر ثبت شد (JV-1404-0930)'
                      : 'سند استهلاک ماه آذر'}
                  </span>
                  {depreciationPosted ? (
                    <span className="px-gutter-md py-1 rounded-md bg-success-container text-on-success-container font-label text-label-sm shrink-0">
                      ثبت قطعی شد
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDepModalOpen(true)}
                      className="px-gutter-md py-1 rounded-md bg-primary text-on-primary cursor-pointer font-label text-label-sm shrink-0"
                    >
                      صدور سند
                    </button>
                  )}
                </div>
              </article>
            </section>
          </div>
        )}
      </div>

      {accountMappingOpen && (
        <div role="dialog" aria-modal="true" aria-label="تنظیم کدینگ دفتر اموال" className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) setAccountMappingOpen(false); }}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between"><h3 className="font-title text-title-md text-on-surface">کدینگ حساب‌های دفتر اموال</h3><button type="button" onClick={() => setAccountMappingOpen(false)} aria-label="بستن" className="w-8 h-8 rounded-full bg-surface-container-low">×</button></div>
            <p className="font-body text-body-sm text-on-surface-variant">این حساب‌ها در اسناد تحصیل، استهلاک دوره‌ای و واگذاری استفاده می‌شوند. کد و عنوان را دقیقاً مطابق سرفصل‌های دفتر کل سازمان وارد کنید. مقادیر اولیه صرفاً پیش‌فرض‌های فعلی برنامه‌اند و اعتبارسنجی آن‌ها با دفتر کل هنوز به اتصال فهرست رسمی حساب‌ها نیاز دارد.</p>
            {([
              ['machineryAsset', 'دارایی ماشین‌آلات'],
              ['fleetAsset', 'دارایی ناوگان'],
              ['itAsset', 'دارایی تجهیزات IT'],
              ['accumulatedDepreciation', 'استهلاک انباشته'],
              ['depreciationExpense', 'هزینه استهلاک'],
              ['disposalLoss', 'زیان واگذاری'],
              ['disposalGain', 'سود واگذاری'],
            ] as const).map(([key, label]) => (
              <div key={key} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-gutter-sm">
                <label className="flex flex-col gap-1 font-label text-label-sm text-on-surface">{label}<input value={mappingDraft[key].code} onChange={(event) => setMappingDraft((prev) => ({ ...prev, [key]: { ...prev[key], code: event.target.value } }))} dir="ltr" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
                <label className="flex flex-col gap-1 font-label text-label-sm text-on-surface">عنوان حساب<input value={mappingDraft[key].title} onChange={(event) => setMappingDraft((prev) => ({ ...prev, [key]: { ...prev[key], title: event.target.value } }))} className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
              </div>
            ))}
            <p className="font-body text-body-sm text-on-surface-variant">کدهای هفت‌گانه باید غیرخالی و یکتا باشند. ذخیره تنظیمات در فضای محلی، رویداد ممیزی و outbox ثبت می‌شود و در فایل پشتیبان نیز نگهداری خواهد شد.</p>
            <button type="button" disabled={Object.values(mappingDraft).some((account) => !account.code.trim() || !account.title.trim()) || new Set(Object.values(mappingDraft).map((account) => account.code.trim())).size !== 7} onClick={() => { setAccountMappingOpen(false); triggerLoad(() => onUpdateFixedAssetAccountMapping(mappingDraft)); }} className="w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-40">ذخیره کدینگ حساب‌ها</button>
          </div>
        </div>
      )}
      {acquisitionOpen && (
        <div role="dialog" aria-modal="true" aria-label="ثبت تحصیل دارایی" className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) setAcquisitionOpen(false); }}>
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between"><h3 className="font-title text-title-md text-on-surface">ثبت تحصیل دارایی ثابت</h3><button type="button" onClick={() => setAcquisitionOpen(false)} aria-label="بستن" className="w-8 h-8 rounded-full bg-surface-container-low">×</button></div>
            <label className="flex flex-col gap-1 font-label text-label-sm">پلاک دارایی<input value={newAssetTag} onChange={(event) => setNewAssetTag(event.target.value)} className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">شرح دارایی<input value={newAssetName} onChange={(event) => setNewAssetName(event.target.value)} className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">گروه دارایی<select value={newAssetCategory} onChange={(event) => setNewAssetCategory(event.target.value as FixedAsset['category'])} className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2"><option value="machinery">ماشین‌آلات</option><option value="fleet">ناوگان</option><option value="it">تجهیزات IT</option></select></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">بهای تمام‌شده (ریال)<input value={newAssetCost} onChange={(event) => setNewAssetCost(event.target.value)} inputMode="numeric" dir="ltr" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">تاریخ تحصیل (شمسی)<input value={newAssetDate} onChange={(event) => setNewAssetDate(event.target.value)} dir="ltr" placeholder="۱۴۰۵/۰۱/۰۱" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">عمر مفید (ماه)<input value={newAssetLife} onChange={(event) => setNewAssetLife(event.target.value)} inputMode="numeric" dir="ltr" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">ارزش اسقاط (ریال)<input value={newAssetSalvage} onChange={(event) => setNewAssetSalvage(event.target.value)} inputMode="numeric" dir="ltr" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">کد حساب بستانکار<input value={acquisitionCreditCode} onChange={(event) => setAcquisitionCreditCode(event.target.value)} dir="ltr" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">عنوان حساب بستانکار<input value={acquisitionCreditTitle} onChange={(event) => setAcquisitionCreditTitle(event.target.value)} className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <p className="font-body text-body-sm text-on-surface-variant">ثبت نهایی، دارایی و سند بدهکار/بستانکار تحصیل را در یک تراکنش ذخیره می‌کند. کد حساب طرف بستانکار باید با سرفصل دفتر کل شما تطبیق داده شود.</p>
            <button type="button" disabled={!newAssetTag.trim() || !newAssetName.trim() || !Number.isSafeInteger(parseAmount(newAssetCost)) || parseAmount(newAssetCost) <= 0 || !Number.isInteger(parseAmount(newAssetLife)) || parseAmount(newAssetLife) < 1 || !Number.isSafeInteger(parseAmount(newAssetSalvage)) || !acquisitionCreditCode.trim() || !acquisitionCreditTitle.trim()} onClick={() => {
              const cost = parseAmount(newAssetCost), usefulLifeMonths = parseAmount(newAssetLife), salvageValue = parseAmount(newAssetSalvage);
              const id = `fa-${Date.now()}`;
              const asset: FixedAsset = { id, tag: newAssetTag.trim(), name: newAssetName.trim(), cost, nbv: cost, category: newAssetCategory, statusLabel: 'فعال', statusTone: 'success', acquisitionDate: newAssetDate.trim(), usefulLifeMonths, salvageValue, accumulatedDepreciation: 0 };
              setAcquisitionOpen(false);
              triggerLoad(() => onAcquireFixedAsset({ asset, date: newAssetDate.trim(), creditAccountCode: acquisitionCreditCode.trim(), creditAccountTitle: acquisitionCreditTitle.trim() }));
              setNewAssetTag(''); setNewAssetName(''); setNewAssetCost('');
            }} className="w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-40">ثبت تحصیل و صدور سند</button>
          </div>
        </div>
      )}
      {disposalAsset && (
        <div role="dialog" aria-modal="true" aria-label="ثبت واگذاری دارایی" className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) setDisposalAsset(null); }}>
          <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between"><h3 className="font-title text-title-md text-on-surface">ثبت واگذاری دارایی</h3><button type="button" onClick={() => setDisposalAsset(null)} aria-label="بستن" className="w-8 h-8 rounded-full bg-surface-container-low">×</button></div>
            <label className="flex flex-col gap-1 font-label text-label-sm">دارایی<select value={disposalAsset.id} onChange={(event) => setDisposalAsset(assets.find((asset) => asset.id === event.target.value) ?? null)} className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2">{assets.filter((asset) => !asset.disposedAt && asset.statusLabel !== 'واگذار شده').map((asset) => <option key={asset.id} value={asset.id}>{asset.tag} · {asset.name}</option>)}</select></label>
            <p className="font-body text-body-sm text-on-surface-variant">ارزش دفتری فعلی: {formatRial(disposalAsset.nbv)} ریال</p>
            <label className="flex flex-col gap-1 font-label text-label-sm">تاریخ واگذاری (شمسی)<input value={disposalDate} onChange={(event) => setDisposalDate(event.target.value)} dir="ltr" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">عواید واگذاری (ریال)<input value={disposalProceeds} onChange={(event) => setDisposalProceeds(event.target.value)} inputMode="numeric" dir="ltr" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">کد حساب بدهکار (بانک/دریافتنی)<input value={disposalDebitCode} onChange={(event) => setDisposalDebitCode(event.target.value)} dir="ltr" className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <label className="flex flex-col gap-1 font-label text-label-sm">عنوان حساب بدهکار<input value={disposalDebitTitle} onChange={(event) => setDisposalDebitTitle(event.target.value)} className="rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" /></label>
            <p className="font-body text-body-sm text-on-surface-variant">سند واگذاری شامل حذف بهای تمام‌شده، تسویه استهلاک انباشته و شناسایی سود یا زیان واگذاری است. حساب‌های ثابت سود/زیان و دارایی باید پیش از استفاده عملیاتی با کدینگ دفتر کل تطبیق داده شوند.</p>
            <button type="button" disabled={!Number.isSafeInteger(parseAmount(disposalProceeds)) || parseAmount(disposalProceeds) < 0 || !disposalDate.trim() || !disposalDebitCode.trim() || !disposalDebitTitle.trim()} onClick={() => {
              const input = { assetId: disposalAsset.id, date: disposalDate.trim(), proceeds: parseAmount(disposalProceeds), debitAccountCode: disposalDebitCode.trim(), debitAccountTitle: disposalDebitTitle.trim() };
              setDisposalAsset(null);
              triggerLoad(() => onDisposeFixedAsset(input));
            }} className="w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-40">ثبت واگذاری و سند حسابداری</button>
          </div>
        </div>
      )}
      {/* Asset depreciation period controls */}
      {depModalOpen && (
        <div role="dialog" aria-modal="true" aria-label="ثبت استهلاک دارایی‌ها" className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) setDepModalOpen(false); }}>
          <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-md text-on-surface">ثبت استهلاک دوره‌ای دارایی‌ها</h3>
              <button type="button" onClick={() => setDepModalOpen(false)} aria-label="بستن" className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant cursor-pointer">
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">close</span>
              </button>
            </div>
            <label className="flex flex-col gap-1 font-label text-label-sm text-on-surface">
              دوره مالی (سال/ماه شمسی)
              <input value={depreciationPeriod} onChange={(event) => setDepreciationPeriod(event.target.value)} placeholder="۱۴۰۵/۰۹" inputMode="numeric" className="w-full rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2 font-mono text-body-md text-on-surface" dir="ltr" />
            </label>
            <p className="font-body text-body-sm text-on-surface-variant">فقط دارایی‌هایی محاسبه می‌شوند که تاریخ تحصیل و عمر مفید معتبر داشته باشند. مبلغ بر اساس روش خط مستقیم و ارزش اسقاط ثبت‌شده محاسبه می‌شود.</p>
            <button type="button" onClick={() => { setDepModalOpen(false); triggerLoad(() => onPostAssetDepreciationPeriod(depreciationPeriod)); }} className="w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm cursor-pointer">محاسبه و ثبت سند دوره</button>
            <button type="button" onClick={() => { setDepModalOpen(false); triggerLoad(() => onReverseAssetDepreciation()); }} className="w-full py-2 rounded-md border border-outline-variant text-on-surface font-label text-label-sm cursor-pointer">برگشت آخرین دوره استهلاک</button>
          </div>
        </div>
      )}
      {termsAsset && (
        <div role="dialog" aria-modal="true" aria-label="برنامه استهلاک دارایی" className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) setTermsAsset(null); }}>
          <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-title text-title-md text-on-surface">برنامه استهلاک دارایی</h3>
              <button type="button" onClick={() => setTermsAsset(null)} aria-label="بستن" className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant">×</button>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">{termsAsset.name} · {termsAsset.tag}</p>
            <label className="flex flex-col gap-1 font-label text-label-sm text-on-surface">
              تاریخ تحصیل (شمسی)
              <input value={termsDate} onChange={(event) => setTermsDate(event.target.value)} placeholder="۱۴۰۵/۰۱/۰۱" dir="ltr" className="w-full rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" />
            </label>
            <label className="flex flex-col gap-1 font-label text-label-sm text-on-surface">
              عمر مفید (ماه)
              <input value={termsLife} onChange={(event) => setTermsLife(event.target.value)} inputMode="numeric" dir="ltr" className="w-full rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" />
            </label>
            <label className="flex flex-col gap-1 font-label text-label-sm text-on-surface">
              ارزش اسقاط (ریال)
              <input value={termsSalvage} onChange={(event) => setTermsSalvage(event.target.value)} inputMode="numeric" dir="ltr" className="w-full rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-2" />
            </label>
            <p className="font-body text-body-sm text-on-surface-variant">این عملیات فقط مشخصات برنامه استهلاک را ذخیره می‌کند و سند تحصیل یا سند حسابداری جدیدی نمی‌سازد. تاریخ تحصیل مبنای محاسبه تجمعی دوره‌ها خواهد بود.</p>
            <button type="button" onClick={() => {
              const digits = (value: string) => value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[,،\s]/g, '');
              const usefulLifeMonths = Number(digits(termsLife));
              const salvageValue = Number(digits(termsSalvage));
              if (!Number.isInteger(usefulLifeMonths) || !Number.isSafeInteger(salvageValue)) return;
              const payload = { assetId: termsAsset.id, acquisitionDate: termsDate, usefulLifeMonths, salvageValue };
              setTermsAsset(null);
              triggerLoad(() => onUpdateAssetDepreciationTerms(payload));
            }} className="w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md">ذخیره برنامه استهلاک</button>
          </div>
        </div>
      )}
    </>
  );
};
