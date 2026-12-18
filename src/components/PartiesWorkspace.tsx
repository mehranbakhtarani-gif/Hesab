import React, { useMemo, useState } from 'react';
import { formatMoney, matchesSearchQuery, toPersianDigits } from '../data/accountingData';
import { computePartySummaries, PRICE_TIER_LABELS } from '../data/enterpriseEngines';
import { PartySortField, sortPartiesByField } from '../data/parityEngines';
import { downloadCsvFile } from '../data/exportUtils';
import { CurrencyUnit, InvoiceRecord, PartyRecord, PriceTierKey } from '../types';
import { LiveTableTotalsBar } from './ParityOverlays';
import {
  BrokerCommissionSettlementPanel,
  ReceivablesFollowupDrawer,
} from './PartiesAndReportsExtras';

interface PartiesWorkspaceProps {
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
  companyName?: string;
  onNotify?: (msg: string) => void;
  onAddParty: (party: PartyRecord) => void;
  onUpdateParty: (party: PartyRecord) => void;
  onPrintInvoice: (inv: InvoiceRecord) => void;
}

const PARTY_TYPE_LABELS: Record<PartyRecord['partyType'], string> = {
  customer: 'مشتری',
  vendor: 'تامین‌کننده',
  both: 'مشتری و تامین‌کننده',
  broker: 'بازاریاب / واسطه',
};

export const PartiesWorkspace: React.FC<PartiesWorkspaceProps> = ({
  parties,
  invoices,
  currencyUnit,
  companyName = 'بیلیون حساب',
  onNotify = () => undefined,
  onAddParty,
  onUpdateParty,
  onPrintInvoice,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | PartyRecord['partyType']>('all');
  const [onlyOverLimit, setOnlyOverLimit] = useState(false);
  const [sortField, setSortField] = useState<PartySortField | null>('netBalanceIrr');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [followupOpen, setFollowupOpen] = useState(false);
  const [brokerPanelOpen, setBrokerPanelOpen] = useState(false);
  const [inspectedPartyId, setInspectedPartyId] = useState<string | null>(null);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [partyType, setPartyType] = useState<PartyRecord['partyType']>('customer');
  const [nationalId, setNationalId] = useState('');
  const [economicCode, setEconomicCode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('تهران');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('150000000');
  const [priceTier, setPriceTier] = useState<PriceTierKey>('wholesale');
  const [discountPct, setDiscountPct] = useState('0');
  const [commissionRate, setCommissionRate] = useState('1.5');
  const [formErr, setFormErr] = useState('');

  const summaries = useMemo(() => computePartySummaries(parties, invoices), [parties, invoices]);

  const filtered = useMemo(() => {
    const base = summaries.filter((row) => {
      if (typeFilter !== 'all' && row.party.partyType !== typeFilter) return false;
      if (onlyOverLimit && !row.overCreditLimit) return false;
      if (
        search.trim() &&
        !matchesSearchQuery(
          `${row.party.name} ${row.party.code} ${row.party.city} ${row.party.phone} ${row.party.nationalId}`,
          search
        )
      ) {
        return false;
      }
      return true;
    });
    return sortPartiesByField(base, sortField, sortDir);
  }, [summaries, typeFilter, onlyOverLimit, search, sortField, sortDir]);

  const toggleSort = (field: PartySortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const inspected = filtered.find((s) => s.party.id === inspectedPartyId) ??
    summaries.find((s) => s.party.id === inspectedPartyId) ?? null;

  const inspectedInvoices = useMemo(() => {
    if (!inspected) return [];
    return invoices.filter(
      (inv) =>
        inv.partyCode === inspected.party.code ||
        inv.partyName.trim() === inspected.party.name.trim()
    );
  }, [inspected, invoices]);

  const totalReceivable = summaries.reduce((s, r) => s + r.openReceivableIrr, 0);
  const totalPayable = summaries.reduce((s, r) => s + r.openPayableIrr, 0);
  const overLimitCount = summaries.filter((r) => r.overCreditLimit).length;

  const openCreateModal = () => {
    setEditingId(null);
    setCode(`C-${1150 + parties.length}`);
    setName('');
    setPartyType('customer');
    setNationalId('');
    setEconomicCode('');
    setPhone('');
    setEmail('');
    setCity('تهران');
    setAddress('');
    setCreditLimit('150000000');
    setPriceTier('wholesale');
    setDiscountPct('0');
    setCommissionRate('1.5');
    setFormErr('');
    setModalOpen(true);
  };

  const openEditModal = (p: PartyRecord) => {
    setEditingId(p.id);
    setCode(p.code);
    setName(p.name);
    setPartyType(p.partyType);
    setNationalId(p.nationalId);
    setEconomicCode(p.economicCode);
    setPhone(p.phone);
    setEmail(p.email);
    setCity(p.city);
    setAddress(p.address);
    setCreditLimit(String(p.creditLimit));
    setPriceTier(p.priceTier);
    setDiscountPct(String(p.discountPct));
    setCommissionRate(String(p.commissionRate ?? 1.5));
    setFormErr('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      setFormErr('نام طرف‌حساب و کد تفصیلی الزامی است.');
      return;
    }
    const payload: PartyRecord = {
      id: editingId ?? `p-${Date.now()}`,
      code: code.trim(),
      name: name.trim(),
      partyType,
      nationalId: nationalId.trim(),
      economicCode: economicCode.trim(),
      phone: phone.trim(),
      email: email.trim(),
      city: city.trim(),
      address: address.trim(),
      creditLimit: Math.max(0, Number(creditLimit) || 0),
      priceTier,
      discountPct: Math.min(100, Math.max(0, Number(discountPct) || 0)),
      commissionRate: partyType === 'broker' ? Number(commissionRate) || 0 : undefined,
      openingBalance: 0,
      status: 'فعال',
    };
    if (editingId) {
      onUpdateParty(payload);
    } else {
      onAddParty(payload);
    }
    setModalOpen(false);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">
              مدیریت طرف‌حساب‌ها، سقف اعتبار و حساب تفصیلی اشخاص
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              مطالبات باز:{' '}
              <span className="font-bold text-success sensitive-money">{formatMoney(totalReceivable, currencyUnit)}</span> · بدهی به تامین‌کنندگان:{' '}
              <span className="font-bold text-light-primary sensitive-money">{formatMoney(totalPayable, currencyUnit)}</span> ·{' '}
              {toPersianDigits(overLimitCount)} هشدار سقف اعتبار
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFollowupOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 text-[12px] font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">notification_important</span>
              پیگیری مطالبات معوق
            </button>
            <button
              type="button"
              onClick={() => setBrokerPanelOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[12px] font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">handshake</span>
              تسویه پورسانت بازاریاب
            </button>
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  'billion-hesab-parties.csv',
                  ['کد تفصیلی', 'نام طرف‌حساب', 'نوع', 'شناسه ملی', 'کد اقتصادی', 'تلفن', 'سقف اعتبار', 'مانده خالص'],
                  filtered.map((r) => [
                    r.party.code,
                    r.party.name,
                    PARTY_TYPE_LABELS[r.party.partyType],
                    r.party.nationalId,
                    r.party.economicCode,
                    r.party.phone,
                    r.party.creditLimit,
                    r.netBalanceIrr,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              خروجی CSV
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">person_add</span>
              تعریف طرف‌حساب جدید
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div className="sm:col-span-2 lg:col-span-5 relative">
            <span className="material-symbols-outlined text-[17px] text-light-on-surface-variant absolute top-2 start-2.5">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام، کد تفصیلی، شناسه ملی، شهر یا موبایل..."
              className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            />
          </div>
          <div className="lg:col-span-5 flex flex-wrap items-center gap-1.5">
            {(['all', 'customer', 'vendor', 'both', 'broker'] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setTypeFilter(tp)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                  typeFilter === tp
                    ? 'bg-light-primary text-white'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                }`}
              >
                {tp === 'all' ? 'همه اشخاص' : PARTY_TYPE_LABELS[tp]}
              </button>
            ))}
          </div>
          <div className="lg:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={() => setOnlyOverLimit((v) => !v)}
              className={`w-full py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                onlyOverLimit
                  ? 'bg-light-error-container text-light-on-error-container border-light-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
              }`}
            >
              عبور از سقف اعتبار ({toPersianDigits(overLimitCount)})
            </button>
          </div>
        </div>
      </article>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        <article
          className={`${
            inspected ? 'xl:col-span-8' : 'xl:col-span-12'
          } min-w-0 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento`}
        >
          <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">
                  <button type="button" onClick={() => toggleSort('code')} className="hover:text-light-primary cursor-pointer font-bold inline-flex items-center gap-0.5">
                    <span>کد</span>
                    {sortField === 'code' && <span className="text-[10px]">{sortDir === 'asc' ? '▲' : '▼'}</span>}
                  </button>
                </th>
                <th className="py-2 px-2">
                  <button type="button" onClick={() => toggleSort('name')} className="hover:text-light-primary cursor-pointer font-bold inline-flex items-center gap-0.5">
                    <span>نام طرف‌حساب / شهر</span>
                    {sortField === 'name' && <span className="text-[10px]">{sortDir === 'asc' ? '▲' : '▼'}</span>}
                  </button>
                </th>
                <th className="py-2 px-2">نوع / سطح قیمت</th>
                <th className="py-2 px-2">شناسه ملی / تماس</th>
                <th className="py-2 px-2 text-end">
                  <button type="button" onClick={() => toggleSort('creditLimit')} className="hover:text-light-primary cursor-pointer font-bold inline-flex items-center gap-0.5">
                    <span>سقف اعتبار</span>
                    {sortField === 'creditLimit' && <span className="text-[10px]">{sortDir === 'asc' ? '▲' : '▼'}</span>}
                  </button>
                </th>
                <th className="py-2 px-2 text-end">
                  <button type="button" onClick={() => toggleSort('netBalanceIrr')} className="hover:text-light-primary cursor-pointer font-bold inline-flex items-center gap-0.5">
                    <span>مانده حساب</span>
                    {sortField === 'netBalanceIrr' && <span className="text-[10px]">{sortDir === 'asc' ? '▲' : '▼'}</span>}
                  </button>
                </th>
                <th className="py-2 px-2 text-end">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {filtered.map((row) => (
                <tr
                  key={row.party.id}
                  className={`hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50 ${
                    inspectedPartyId === row.party.id ? 'bg-light-primary/5 dark:bg-dark-primary-container/15' : ''
                  }`}
                >
                  <td className="py-2.5 px-2 font-mono font-bold">{row.party.code}</td>
                  <td className="py-2.5 px-2">
                    <button
                      type="button"
                      onClick={() => setInspectedPartyId(row.party.id)}
                      className="font-bold hover:text-light-primary cursor-pointer text-right"
                    >
                      {row.party.name}
                    </button>
                    <div className="text-[11px] text-light-on-surface-variant">{row.party.city}</div>
                  </td>
                  <td className="py-2.5 px-2 text-[11px]">
                    <div>{PARTY_TYPE_LABELS[row.party.partyType]}</div>
                    <div className="text-light-on-surface-variant">{PRICE_TIER_LABELS[row.party.priceTier]}</div>
                  </td>
                  <td className="py-2.5 px-2 font-mono text-[11px]" dir="ltr">
                    <div>{row.party.nationalId || '—'}</div>
                    <div className="text-light-on-surface-variant">{row.party.phone || '—'}</div>
                  </td>
                  <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                    {row.party.creditLimit > 0 ? formatMoney(row.party.creditLimit, currencyUnit, false) : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                    <span
                      className={`font-bold ${
                        row.overCreditLimit
                          ? 'text-light-primary'
                          : row.netBalanceIrr > 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {row.netBalanceIrr === 0
                        ? 'تسویه'
                        : `${formatMoney(Math.abs(row.netBalanceIrr), currencyUnit, false)} ${
                            row.netBalanceIrr > 0 ? 'بد' : 'بس'
                          }`}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-end">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setInspectedPartyId(row.party.id)}
                        className="px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] cursor-pointer"
                      >
                        گردش
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(row.party)}
                        className="px-2 py-1 rounded-lg bg-light-primary/10 text-light-primary text-[11px] font-semibold cursor-pointer"
                      >
                        ویرایش
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <LiveTableTotalsBar
            count={filtered.length}
            currencyUnit={currencyUnit}
            metrics={[
              {
                label: 'مطالبات فیلترشده',
                valueIrr: filtered.reduce((s, r) => s + r.openReceivableIrr, 0),
                tone: 'success',
              },
              {
                label: 'بدهی فیلترشده',
                valueIrr: filtered.reduce((s, r) => s + r.openPayableIrr, 0),
                tone: 'danger',
              },
            ]}
          />
        </article>

        <ReceivablesFollowupDrawer
          open={followupOpen}
          summaries={summaries}
          invoices={invoices}
          companyName={companyName}
          currencyUnit={currencyUnit}
          onNotify={onNotify}
          onClose={() => setFollowupOpen(false)}
        />
        <BrokerCommissionSettlementPanel
          open={brokerPanelOpen}
          parties={parties}
          invoices={invoices}
          currencyUnit={currencyUnit}
          onSettleBroker={(brokerName, amt) =>
            onNotify(`تسویه پورسانت ${brokerName} به مبلغ ${formatMoney(amt, currencyUnit)} ثبت شد.`)
          }
          onClose={() => setBrokerPanelOpen(false)}
        />

        {inspected && (
          <aside className="xl:col-span-4 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3 text-[12px]">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <div>
                <h2 className="font-title text-[14px] font-bold">{inspected.party.name}</h2>
                <div className="text-[11px] text-light-on-surface-variant">
                  کد تفصیلی: {inspected.party.code} · کد اقتصادی: {inspected.party.economicCode || 'ثبت‌نشده'}
                </div>
              </div>
              <button type="button" onClick={() => setInspectedPartyId(null)} className="cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container space-y-1">
              <div className="flex justify-between">
                <span>کل فروش ثبت‌شده:</span>
                <span className="font-bold sensitive-money">{formatMoney(inspected.totalSalesIrr, currencyUnit)}</span>
              </div>
              <div className="flex justify-between">
                <span>مانده دریافتنی باز:</span>
                <span className="font-bold sensitive-money">{formatMoney(inspected.openReceivableIrr, currencyUnit)}</span>
              </div>
              {inspected.overCreditLimit && (
                <div className="text-[11px] font-bold text-light-primary pt-1">
                  ⚠ مانده فعلی از سقف اعتبار مجاز فراتر رفته است.
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold">فاکتورهای مرتبط ({toPersianDigits(inspectedInvoices.length)}):</div>
              {inspectedInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="p-2 rounded-lg bg-light-surface-container-low/75 dark:bg-dark-surface-container border border-light-outline-variant flex items-center justify-between"
                >
                  <div>
                    <div className="font-mono font-bold">{inv.invoiceNumber}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant">{inv.date} · {inv.status}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold sensitive-money">{formatMoney(inv.amount, currencyUnit, false)}</span>
                    <button
                      type="button"
                      onClick={() => onPrintInvoice(inv)}
                      className="p-1 rounded bg-light-primary/10 text-light-primary cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[14px]">print</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* Add/Edit Party Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 text-[12px] max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">
                {editingId ? 'ویرایش پرونده طرف‌حساب' : 'تعریف طرف‌حساب جدید'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            {formErr && <div className="p-2 rounded bg-light-error-container text-light-on-error-container">{formErr}</div>}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نام کامل / شرکت *</span>
                <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">کد تفصیلی *</span>
                <input type="text" dir="ltr" required value={code} onChange={(e) => setCode(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع طرف‌حساب</span>
                <select value={partyType} onChange={(e) => setPartyType(e.target.value as PartyRecord['partyType'])} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  {(Object.keys(PARTY_TYPE_LABELS) as PartyRecord['partyType'][]).map((t) => (
                    <option key={t} value={t}>{PARTY_TYPE_LABELS[t]}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شناسه ملی / کد ملی</span>
                <input type="text" dir="ltr" value={nationalId} onChange={(e) => setNationalId(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">کد اقتصادی (ماده ۱۶۹)</span>
                <input type="text" dir="ltr" value={economicCode} onChange={(e) => setEconomicCode(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تلفن / موبایل</span>
                <input type="text" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">سقف اعتبار (ریال)</span>
                <input type="number" min={0} dir="ltr" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">سطح قیمت پیش‌فرض</span>
                <select value={priceTier} onChange={(e) => setPriceTier(e.target.value as PriceTierKey)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  {(Object.keys(PRICE_TIER_LABELS) as PriceTierKey[]).map((pt) => (
                    <option key={pt} value={pt}>{PRICE_TIER_LABELS[pt]}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تخفیف توافقی (٪)</span>
                <input type="number" min={0} max={100} value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شهر</span>
                <input type="text" value={city} onChange={(e) => setCity(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ایمیل رسمی</span>
                <input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              {partyType === 'broker' ? (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">نرخ پورسانت بازاریابی (٪)</span>
                  <input type="number" step="0.1" value={commissionRate} onChange={(e) => setCommissionRate(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
                </label>
              ) : (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">نشانی کامل</span>
                  <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-1.5 rounded-xl bg-light-surface-container font-semibold cursor-pointer">انصراف</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">ذخیره طرف‌حساب</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
