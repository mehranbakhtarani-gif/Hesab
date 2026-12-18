import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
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
  const [partyImportOpen, setPartyImportOpen] = useState(false);
  const [partyImportHeaders, setPartyImportHeaders] = useState<string[]>([]);
  const [partyImportRows, setPartyImportRows] = useState<Record<string, unknown>[]>([]);
  const [partyImportMap, setPartyImportMap] = useState<Record<string, string>>({});
  const [partyImportName, setPartyImportName] = useState('');
  const [partyImportError, setPartyImportError] = useState('');


  const partyImportFields = [
    { key: 'name', label: 'نام طرف‌حساب', aliases: ['name', 'نام', 'نام طرف حساب', 'نام طرف‌حساب', 'نام شرکت', 'مشتری'] },
    { key: 'code', label: 'کد تفصیلی', aliases: ['code', 'کد', 'کد تفصیلی', 'کد مشتری'] },
    { key: 'partyType', label: 'نوع شخص', aliases: ['type', 'partytype', 'نوع', 'نوع شخص', 'نوع طرف حساب'] },
    { key: 'phone', label: 'تلفن', aliases: ['phone', 'mobile', 'تلفن', 'موبایل', 'شماره تماس'] },
    { key: 'nationalId', label: 'شناسه ملی', aliases: ['nationalid', 'national id', 'شناسه ملی', 'کد ملی'] },
    { key: 'economicCode', label: 'کد اقتصادی', aliases: ['economiccode', 'economic code', 'کد اقتصادی'] },
    { key: 'creditLimit', label: 'سقف اعتبار', aliases: ['creditlimit', 'credit limit', 'سقف اعتبار', 'اعتبار'] },
    { key: 'openingBalance', label: 'مانده اول دوره', aliases: ['openingbalance', 'opening balance', 'مانده', 'مانده اول دوره'] },
    { key: 'city', label: 'شهر', aliases: ['city', 'شهر'] },
    { key: 'address', label: 'نشانی', aliases: ['address', 'آدرس', 'نشانی'] },
    { key: 'email', label: 'ایمیل', aliases: ['email', 'ایمیل'] },
  ];
  const normalizePartyHeader = (v: string) => v.toLowerCase().replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/[\u200c\s_\-]/g, '').trim();
  const parsePartyImportNumber = (v: unknown) => {
    const raw = String(v ?? '').replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/,/g, '').trim();
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  };
  const partyImportCandidates = useMemo(() => partyImportRows.map((row, i) => {
    const cell = (key: string) => String(row[partyImportMap[key] ?? ''] ?? '').trim();
    const rawType = cell('partyType').toLowerCase();
    const partyType: PartyRecord['partyType'] = rawType.includes('تامین') || rawType.includes('تأمین') || rawType.includes('vendor') ? 'vendor' : rawType.includes('هردو') || rawType.includes('هر دو') || rawType.includes('both') ? 'both' : rawType.includes('واسطه') || rawType.includes('بازاریاب') || rawType.includes('broker') ? 'broker' : 'customer';
    return {
      id: `party-import-${i}`, code: cell('code') || `IMP-P-${i + 1}`, name: cell('name'), partyType,
      nationalId: cell('nationalId'), economicCode: cell('economicCode'), phone: cell('phone'),
      email: cell('email'), city: cell('city') || 'تهران', address: cell('address'),
      creditLimit: Math.max(0, parsePartyImportNumber(row[partyImportMap.creditLimit ?? ''])),
      priceTier: 'wholesale' as PriceTierKey, discountPct: 0,
      openingBalance: parsePartyImportNumber(row[partyImportMap.openingBalance ?? '']),
      status: 'فعال' as const,
    };
  }), [partyImportRows, partyImportMap]);
  const partyImportDuplicates = useMemo(() => {
    const codes = new Set(parties.map(p => p.code.trim().toLowerCase()));
    const ids = new Set(parties.filter(p => p.nationalId).map(p => p.nationalId.trim()));
    const seenCodes = new Set<string>(), seenIds = new Set<string>();
    return partyImportCandidates.filter(p => {
      const code = p.code.trim().toLowerCase(), nid = p.nationalId.trim();
      const duplicate = !p.name || codes.has(code) || seenCodes.has(code) || (!!nid && (ids.has(nid) || seenIds.has(nid)));
      seenCodes.add(code); if (nid) seenIds.add(nid);
      return duplicate;
    }).length;
  }, [partyImportCandidates, parties]);
  const readPartyImportFile = async (file?: File) => {
    if (!file) return;
    try {
      setPartyImportError('');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error('برگه‌ای در فایل پیدا نشد.');
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (!rows.length) throw new Error('فایل ردیف داده ندارد.');
      const headers = Object.keys(rows[0]), map: Record<string, string> = {};
      partyImportFields.forEach(field => {
        const match = headers.find(header => field.aliases.some(alias => normalizePartyHeader(alias) === normalizePartyHeader(header)));
        if (match) map[field.key] = match;
      });
      if (!map.name) throw new Error('ستون نام طرف‌حساب شناسایی نشد؛ نگاشت را بررسی کنید.');
      setPartyImportHeaders(headers); setPartyImportRows(rows); setPartyImportMap(map); setPartyImportName(file.name);
    } catch (error) {
      setPartyImportError(error instanceof Error ? error.message : 'خواندن فایل ناموفق بود.');
      setPartyImportHeaders([]); setPartyImportRows([]); setPartyImportName('');
    }
  };
  const commitPartyImport = () => {
    const codes = new Set(parties.map(p => p.code.trim().toLowerCase()));
    const ids = new Set(parties.filter(p => p.nationalId).map(p => p.nationalId.trim()));
    const seenCodes = new Set<string>(), seenIds = new Set<string>();
    const accepted = partyImportCandidates.filter(p => {
      const code = p.code.trim().toLowerCase(), nid = p.nationalId.trim();
      if (!p.name || codes.has(code) || seenCodes.has(code) || (!!nid && (ids.has(nid) || seenIds.has(nid)))) return false;
      seenCodes.add(code); if (nid) seenIds.add(nid); return true;
    }).map((p, i) => ({...p, id: `party-import-${Date.now()}-${i}`}));
    accepted.forEach(onAddParty);
    onNotify(`${toPersianDigits(accepted.length)} طرف‌حساب وارد شد؛ موارد تکراری یا فاقد نام نادیده گرفته شدند.`);
    setPartyImportOpen(false); setPartyImportRows([]); setPartyImportHeaders([]); setPartyImportMap({}); setPartyImportName('');
  };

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
            <button type="button" onClick={() => setPartyImportOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-semibold cursor-pointer">
              <span className="material-symbols-outlined text-[16px]">upload_file</span> ورود گروهی از Excel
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
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div className="md:col-span-5 relative">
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
          <div className="md:col-span-5 flex flex-wrap items-center gap-1.5">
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
          <div className="md:col-span-2 flex justify-end">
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
          } bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento overflow-x-auto`}
        >
          <table className="w-full text-right border-collapse text-[12px]">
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

      {partyImportOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setPartyImportOpen(false)}>
          <div onClick={e => e.stopPropagation()} className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]">
            <div className="flex items-center justify-between"><h2 className="font-title text-[15px] font-bold">ورود گروهی طرف‌حساب‌ها از Excel / CSV</h2><button type="button" onClick={() => setPartyImportOpen(false)}>بستن</button></div>
            <p className="text-light-on-surface-variant">نام طرف‌حساب الزامی است. کد خالی خودکار ساخته می‌شود؛ کد یا شناسه ملی تکراری ثبت نمی‌شود.</p>
            <label className="rounded-xl border border-dashed border-light-outline-variant p-3 flex flex-col gap-1"><span className="font-semibold">انتخاب فایل</span><input type="file" accept=".xlsx,.xls,.csv" onChange={e => readPartyImportFile(e.target.files?.[0])}/>{partyImportName && <span>{partyImportName} · {toPersianDigits(partyImportRows.length)} ردیف</span>}{partyImportError && <span className="text-rose-600">{partyImportError}</span>}</label>
            {partyImportHeaders.length > 0 && <>
              <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3"><div className="font-semibold mb-2">نگاشت ستون‌ها</div><div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {partyImportFields.map(field => <label key={field.key} className="flex flex-col gap-1 text-[10px]"><span>{field.label}</span><select value={partyImportMap[field.key] ?? ''} onChange={e => setPartyImportMap(prev => ({...prev, [field.key]: e.target.value}))} className="min-w-0 px-2 py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low"><option value="">— انتخاب نشده —</option>{partyImportHeaders.map(header => <option key={header} value={header}>{header}</option>)}</select></label>)}
              </div></div>
              <div className="flex flex-wrap gap-3"><span className="text-emerald-700">قابل ثبت: {toPersianDigits(partyImportCandidates.length-partyImportDuplicates)}</span><span className="text-amber-700">تکراری / ناقص: {toPersianDigits(partyImportDuplicates)}</span></div>
              <div className="max-h-36 overflow-auto rounded-lg border border-light-outline-variant">{partyImportCandidates.slice(0,8).map((p,i)=><div key={i} className="px-2.5 py-1.5 border-b border-light-outline-variant flex justify-between gap-2"><span>{p.code} · {p.name || 'بدون نام'}</span><span>{p.phone}</span></div>)}</div>
            </>}
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setPartyImportOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container">انصراف</button><button type="button" disabled={!partyImportRows.length || partyImportCandidates.length===partyImportDuplicates} onClick={commitPartyImport} className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-40">ثبت {toPersianDigits(partyImportCandidates.length-partyImportDuplicates)} طرف‌حساب</button></div>
          </div>
        </div>
      )}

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
            className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px] max-h-[90vh] overflow-y-auto"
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

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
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
