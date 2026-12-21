import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  matchesSearchQuery,
  numberToPersianWords,
  toPersianDigits,
} from '../data/accountingData';
import { computePartySummaries, parseBatchPartiesRows, PRICE_TIER_LABELS } from '../data/enterpriseEngines';
import { PartySortField, sortPartiesByField } from '../data/parityEngines';
import { downloadCsvFile, parseDelimitedTextRows, parseSpreadsheetOrCsvRows } from '../data/exportUtils';
import { loadStored, saveStored } from '../data/storage';
import { isEditableTarget } from '../hooks/useAccountingShortcuts';
import { CurrencyUnit, InvoiceRecord, PartyFollowupNote, PartyRecord, PriceTierKey } from '../types';
import { MobileTableStatusBar } from './MobileTableStatusBar';
import { LiveTableTotalsBar } from './ParityOverlays';
import { QuickPeekCard } from './QuickPeekCard';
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
  onSaveFollowupNote: (entry: PartyFollowupNote) => Promise<void>;
  onAddParty: (party: PartyRecord) => void | boolean | Promise<void | boolean>;
  onBulkImportParties?: (parties: PartyRecord[]) => void | boolean | Promise<void | boolean>;
  onUpdateParty: (party: PartyRecord) => void | boolean | Promise<void | boolean>;
  onPrintInvoice: (inv: InvoiceRecord) => void;
  onSettleBroker?: (brokerName: string, amountIrr: number) => void;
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
  onSaveFollowupNote,
  onAddParty,
  onBulkImportParties,
  onUpdateParty,
  onPrintInvoice,
  onSettleBroker,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | PartyRecord['partyType']>('all');
  const [onlyOverLimit, setOnlyOverLimit] = useState(false);
  const [sortField, setSortField] = useState<PartySortField | null>('netBalanceIrr');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [followupOpen, setFollowupOpen] = useState(false);
  const [brokerPanelOpen, setBrokerPanelOpen] = useState(false);
  const [inspectedPartyId, setInspectedPartyId] = useState<string | null>(null);
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const [quickPeekParty, setQuickPeekParty] = useState<typeof filtered[number] | null>(null);
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [batchPartyText, setBatchPartyText] = useState(
    'C-2010,شرکت بافت توس,مشتری,10380123456,411122334455,09121112233,مشهد,300000000,0'
  );
  const partyFileRef = useRef<HTMLInputElement>(null);
  const partySearchRef = useRef<HTMLInputElement>(null);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineCredit, setInlineCredit] = useState('');
  const [inlineStatus, setInlineStatus] = useState<PartyRecord['status']>('فعال');
  const [confirmPartyId, setConfirmPartyId] = useState<string | null>(null);
  const [presetName, setPresetName] = useState('');
  const [savedPresets, setSavedPresets] = useState<
    Array<{ id: string; label: string; search: string; typeFilter: 'all' | PartyRecord['partyType']; onlyOverLimit: boolean }>
  >(() => loadStored('bh_saved_filters_parties', []));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.key === '/' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        partySearchRef.current?.focus();
      } else if (e.key === 'Escape' && !confirmPartyId && !modalOpen && !batchImportOpen) {
        setSearch('');
        setTypeFilter('all');
        setOnlyOverLimit(false);
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey && !modalOpen && !batchImportOpen && e.key.toLowerCase() === 'j' && filtered.length > 0) {
        e.preventDefault();
        setFocusedIdx((prev) => {
          const next = Math.min(filtered.length - 1, prev + 1);
          document.querySelector(`[data-party-row="${next}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey && !modalOpen && !batchImportOpen && e.key.toLowerCase() === 'k' && filtered.length > 0) {
        e.preventDefault();
        setFocusedIdx((prev) => {
          const next = prev <= 0 ? 0 : prev - 1;
          document.querySelector(`[data-party-row="${next}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (e.key === 'Enter' && !modalOpen && !batchImportOpen && focusedIdx >= 0 && focusedIdx < filtered.length && !e.ctrlKey && !e.altKey) {
        const tgt = e.target as HTMLElement | null;
        if (tgt?.tagName === 'BUTTON' || tgt?.tagName === 'A') return;
        e.preventDefault();
        setInspectedPartyId(filtered[focusedIdx].party.id);
      } else if (e.key === ' ' && !modalOpen && !batchImportOpen && focusedIdx >= 0 && focusedIdx < filtered.length && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const tgt = e.target as HTMLElement | null;
        if (tgt?.tagName === 'BUTTON' || tgt?.tagName === 'A') return;
        e.preventDefault();
        const item = filtered[focusedIdx];
        setQuickPeekParty((cur) => (cur?.party.id === item.party.id ? null : item));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
  const [initialFormSnap, setInitialFormSnap] = useState('');

  const currentFormSnap = useMemo(
    () =>
      JSON.stringify({
        name,
        code,
        partyType,
        nationalId,
        economicCode,
        phone,
        email,
        city,
        address,
        creditLimit,
        priceTier,
        discountPct,
        commissionRate,
      }),
    [name, code, partyType, nationalId, economicCode, phone, email, city, address, creditLimit, priceTier, discountPct, commissionRate]
  );
  const isModalDirty = modalOpen && initialFormSnap !== '' && currentFormSnap !== initialFormSnap;

  const copyToClipboard = (text: string, label: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => onNotify(`${label} کپی شد.`),
        () => onNotify(`امکان کپی خودکار ${label} وجود ندارد.`)
      );
    } else {
      onNotify(`${label}: ${text}`);
    }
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
    const nextCode = `C-${1150 + parties.length}`;
    setEditingId(null);
    setCode(nextCode);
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
    setInitialFormSnap(
      JSON.stringify({
        name: '',
        code: nextCode,
        partyType: 'customer',
        nationalId: '',
        economicCode: '',
        phone: '',
        email: '',
        city: 'تهران',
        address: '',
        creditLimit: '150000000',
        priceTier: 'wholesale',
        discountPct: '0',
        commissionRate: '1.5',
      })
    );
    setModalOpen(true);
  };

  const openEditModal = (p: PartyRecord) => {
    const nextCredit = String(p.creditLimit);
    const nextDisc = String(p.discountPct);
    const nextComm = String(p.commissionRate ?? 1.5);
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
    setCreditLimit(nextCredit);
    setPriceTier(p.priceTier);
    setDiscountPct(nextDisc);
    setCommissionRate(nextComm);
    setFormErr('');
    setInitialFormSnap(
      JSON.stringify({
        name: p.name,
        code: p.code,
        partyType: p.partyType,
        nationalId: p.nationalId,
        economicCode: p.economicCode,
        phone: p.phone,
        email: p.email,
        city: p.city,
        address: p.address,
        creditLimit: nextCredit,
        priceTier: p.priceTier,
        discountPct: nextDisc,
        commissionRate: nextComm,
      })
    );
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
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
      const committed = await onUpdateParty(payload);
      if (committed === false) return;
    } else {
      const committed = await onAddParty(payload);
      if (committed === false) return;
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
            {onBulkImportParties && (
              <button
                type="button"
                onClick={() => setBatchImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[16px]">upload_file</span>
                ورود گروهی Excel/CSV
              </button>
            )}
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

        {/* Filter Bar (Sticky search on mobile) */}
        <div className="sticky top-[62px] z-20 sm:static grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 pt-2 bg-light-surface-container-lowest/92 dark:bg-dark-surface-container-low/92 sm:bg-transparent sm:dark:bg-transparent backdrop-blur-sm sm:backdrop-blur-none pb-1.5 -mx-1 px-1 rounded-xl sm:rounded-none sm:mx-0 sm:px-0 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div className="sm:col-span-2 lg:col-span-5 relative">
            <span className="material-symbols-outlined text-[17px] text-light-on-surface-variant absolute top-2 start-2.5">
              search
            </span>
            <input
              ref={partySearchRef}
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
                className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer min-h-[32px] ${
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
              className={`w-full py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer min-h-[36px] ${
                onlyOverLimit
                  ? 'bg-light-error-container text-light-on-error-container border-light-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
              }`}
            >
              عبور از سقف اعتبار ({toPersianDigits(overLimitCount)})
            </button>
          </div>
        </div>

        {/* Saved Filter Presets + Keyboard Hints */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/60 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-light-on-surface-variant">فیلترهای ذخیره‌شده:</span>
            {savedPresets.map((pr) => (
              <span
                key={pr.id}
                className="inline-flex items-center gap-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant px-2 py-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSearch(pr.search);
                    setTypeFilter(pr.typeFilter);
                    setOnlyOverLimit(pr.onlyOverLimit);
                  }}
                  className="font-semibold hover:text-light-primary cursor-pointer"
                >
                  {pr.label}
                </button>
                <button
                  type="button"
                  aria-label={`حذف فیلتر ${pr.label}`}
                  onClick={() => {
                    const next = savedPresets.filter((x) => x.id !== pr.id);
                    setSavedPresets(next);
                    saveStored('bh_saved_filters_parties', next);
                  }}
                  className="text-light-on-surface-variant hover:text-rose-600 cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="نام فیلتر..."
              className="w-28 px-2 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
            />
            <button
              type="button"
              onClick={() => {
                const label = presetName.trim();
                if (!label) return;
                const next = [
                  ...savedPresets,
                  { id: `pf-${Date.now()}`, label, search, typeFilter, onlyOverLimit },
                ];
                setSavedPresets(next);
                saveStored('bh_saved_filters_parties', next);
                setPresetName('');
                onNotify(`فیلتر «${label}» ذخیره شد.`);
              }}
              className="px-2.5 py-1 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 font-semibold cursor-pointer"
            >
              ذخیره فیلتر
            </button>
          </div>
          <div className="hidden md:flex items-center gap-2 text-[10.5px] text-light-on-surface-variant">
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">/</kbd> جستجو</span>
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Esc</kbd> پاک‌سازی فیلتر</span>
          </div>
        </div>
      </article>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        <article
          className={`${
            inspected ? 'xl:col-span-8' : 'xl:col-span-12'
          } min-w-0 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento`}
        >
          {/* Mobile Card View (<md) */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((row) => (
              <div
                key={row.party.id}
                className={`bh-mobile-card ${
                  inspectedPartyId === row.party.id ? 'border-light-primary/60 bg-light-primary/5 dark:bg-dark-primary-container/15' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectedPartyId(row.party.id)}
                    className="text-right min-w-0 cursor-pointer"
                  >
                    <div className="font-bold text-[13px] truncate">{row.party.name}</div>
                    <div className="text-[11px] text-light-on-surface-variant truncate">
                      <span className="font-mono">{row.party.code}</span> · {row.party.city} · {PARTY_TYPE_LABELS[row.party.partyType]}
                    </div>
                  </button>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                      row.overCreditLimit
                        ? 'bg-light-error-container text-light-on-error-container'
                        : row.party.status === 'فعال'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {row.overCreditLimit ? 'بیش از سقف' : row.party.status}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-[11px] text-light-on-surface-variant">
                    {PRICE_TIER_LABELS[row.party.priceTier]}
                    {row.party.phone ? ` · ${row.party.phone}` : ''}
                  </span>
                  <span
                    className={`font-bold tabular-nums sensitive-money ${
                      row.overCreditLimit
                        ? 'text-light-primary'
                        : row.netBalanceIrr > 0
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {row.netBalanceIrr === 0
                      ? 'تسویه'
                      : `${formatMoney(Math.abs(row.netBalanceIrr), currencyUnit, false)} ${row.netBalanceIrr > 0 ? 'بد' : 'بس'}`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                  <div className="flex items-center gap-1.5">
                    {row.party.phone && (
                      <>
                        <a
                          href={`tel:${row.party.phone}`}
                          aria-label={`تماس با ${row.party.name}`}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/30"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">call</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(row.party.phone, 'شماره تماس')}
                          aria-label={`کپی شماره ${row.party.name}`}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">content_copy</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          row.netBalanceIrr === 0
                            ? `${row.party.name}: تسویه`
                            : `${row.party.name}: ${formatMoney(Math.abs(row.netBalanceIrr), currencyUnit, false)} ${row.netBalanceIrr > 0 ? 'بدهکار' : 'بستانکار'}`,
                          'مانده حساب'
                        )
                      }
                      aria-label={`کپی مانده حساب ${row.party.name}`}
                      title="کپی مانده حساب"
                      className="inline-flex items-center gap-1 px-2.5 h-9 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">account_balance_wallet</span>
                      <span>کپی مانده</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInspectedPartyId(row.party.id)}
                      className="px-3 h-9 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
                    >
                      گردش
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPartyId(row.party.id)}
                      aria-label={`گواهی مانده حساب ${row.party.name}`}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">verified</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(row.party)}
                      className="px-3 h-9 rounded-lg bg-light-primary/10 text-light-primary text-[11.5px] font-bold cursor-pointer"
                    >
                      ویرایش
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Tablet & Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto max-h-[68vh] bh-table-sticky-head">
          <table className="w-full min-w-[600px] text-right border-collapse text-[12px]">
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
                <th className="hidden lg:table-cell py-2 px-2">شناسه ملی / تماس</th>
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
              {filtered.map((row, idx) => (
                <React.Fragment key={row.party.id}>
                <tr
                  data-party-row={idx}
                  onClick={() => setFocusedIdx(idx)}
                  className={`hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50 transition-colors ${
                    inspectedPartyId === row.party.id ? 'bg-light-primary/5 dark:bg-dark-primary-container/15' : ''
                  } ${
                    focusedIdx === idx
                      ? 'ring-2 ring-inset ring-light-primary/55 bg-light-primary/[0.04] dark:bg-dark-primary-container/20'
                      : ''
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
                  <td className="hidden lg:table-cell py-2.5 px-2 font-mono text-[11px]" dir="ltr">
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
                        onClick={() => {
                          if (inlineEditId === row.party.id) {
                            setInlineEditId(null);
                          } else {
                            setInlineEditId(row.party.id);
                            setInlineCredit(String(row.party.creditLimit));
                            setInlineStatus(row.party.status);
                          }
                        }}
                        title="ویرایش سریع اعتبار و وضعیت"
                        className="p-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">bolt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmPartyId(row.party.id)}
                        title="گواهی تاییدیه مانده حساب قابل چاپ"
                        className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">verified</span>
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
                {inlineEditId === row.party.id && (
                  <tr className="bg-amber-500/5 dark:bg-amber-500/10">
                    <td colSpan={7} className="px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">ویرایش سریع «{row.party.name}»:</span>
                          <label className="inline-flex items-center gap-1">
                            <span>سقف اعتبار (ریال):</span>
                            <input type="number" dir="ltr" value={inlineCredit} onChange={(e) => setInlineCredit(e.target.value)} className="w-28 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
                          </label>
                          <select value={inlineStatus} onChange={(e) => setInlineStatus(e.target.value as PartyRecord['status'])} className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                            <option value="فعال">فعال</option>
                            <option value="اعتبار محدود">اعتبار محدود</option>
                            <option value="مسدود">مسدود</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => setInlineEditId(null)} className="px-2.5 py-1 rounded bg-light-surface-container cursor-pointer">انصراف</button>
                          <button
                            type="button"
                            onClick={async () => {
                              const committed = await onUpdateParty({
                                ...row.party,
                                creditLimit: Math.max(0, Number(inlineCredit) || 0),
                                status: inlineStatus,
                              });
                              if (committed === false) return;
                              setInlineEditId(null);
                            }}
                            className="px-3 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                          >
                            ذخیره سریع
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
                </React.Fragment>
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
          onSaveNote={onSaveFollowupNote}
          onClose={() => setFollowupOpen(false)}
        />
        <BrokerCommissionSettlementPanel
          open={brokerPanelOpen}
          parties={parties}
          invoices={invoices}
          currencyUnit={currencyUnit}
          onSettleBroker={(brokerName, amt) => {
            if (onSettleBroker) {
              onSettleBroker(brokerName, amt);
            } else {
              onNotify(`تسویه پورسانت ${brokerName} به مبلغ ${formatMoney(amt, currencyUnit)} ثبت شد.`);
            }
          }}
          onClose={() => setBrokerPanelOpen(false)}
        />

        {inspected && (
          <aside className="xl:col-span-4 xl:sticky xl:top-[80px] self-start bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3 text-[12px]">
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
              <button
                type="button"
                onClick={() => setConfirmPartyId(inspected.party.id)}
                className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11.5px] font-bold cursor-pointer min-h-[36px]"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">print</span>
                گواهی تاییدیه مانده حساب
              </button>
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
            <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-title text-[15px] font-bold truncate">
                  {editingId ? 'ویرایش پرونده طرف‌حساب' : 'تعریف طرف‌حساب جدید'}
                </h2>
                {isModalDirty && (
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                    تغییرات ذخیره‌نشده
                  </span>
                )}
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer shrink-0">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            {formErr && <div className="animate-shake p-2 rounded bg-light-error-container text-light-on-error-container">{formErr}</div>}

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

      {/* Batch Party Excel/CSV Import Modal */}
      {batchImportOpen && onBulkImportParties && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          onClick={() => setBatchImportOpen(false)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-title text-[15px] font-bold">ورود گروهی طرف‌حساب‌ها از اکسل / CSV</h2>
              <div>
                <input
                  ref={partyFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const rows = await parseSpreadsheetOrCsvRows(file);
                      if (rows.length > 0) setBatchPartyText(rows.map((r) => r.join(',')).join('\n'));
                    } catch {
                      onNotify('خطا در خواندن فایل انتخابی.');
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => partyFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary/15 text-light-tertiary dark:text-dark-tertiary text-[11px] font-bold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">upload_file</span>
                  بارگذاری فایل Excel/CSV
                </button>
              </div>
            </div>
            <p className="text-[11px] text-light-on-surface-variant">
              ستون‌ها: کد تفصیلی، نام، نوع (مشتری/تامین‌کننده/هر دو/بازاریاب)، شناسه ملی، کد اقتصادی، تلفن، شهر، سقف اعتبار، مانده اول دوره
            </p>
            <textarea rows={5} dir="ltr" value={batchPartyText} onChange={(e) => setBatchPartyText(e.target.value)} className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBatchImportOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button
                type="button"
                onClick={async () => {
                  const parsed = parseBatchPartiesRows(parseDelimitedTextRows(batchPartyText));
                  if (parsed.length > 0) {
                    const committed = await onBulkImportParties(parsed);
                    if (committed === false) return;
                  }
                  setBatchImportOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
              >
                افزودن {toPersianDigits(parseBatchPartiesRows(parseDelimitedTextRows(batchPartyText)).length)} طرف‌حساب
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Customer Balance Confirmation Certificate */}
      {confirmPartyId && (() => {
        const summary = summaries.find((s) => s.party.id === confirmPartyId);
        if (!summary) return null;
        const p = summary.party;
        const settledPaymentsIrr = invoices
          .filter(
            (inv) =>
              (inv.partyCode === p.code || inv.partyName.trim() === p.name.trim()) &&
              inv.invoiceType === 'sale' &&
              inv.status !== 'ابطال‌شده'
          )
          .reduce((s, inv) => s + (inv.paidAmount ?? (inv.status === 'تسویه شده' ? inv.amount : 0)), 0);
        const closingIrr = summary.netBalanceIrr;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
            role="dialog"
            aria-modal="true"
            onClick={() => setConfirmPartyId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="print-sheet w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl bg-white dark:bg-dark-surface-container-low text-slate-900 dark:text-dark-on-surface border border-light-outline-variant p-6 shadow-2xl space-y-4 text-[12.5px]"
            >
              <div className="flex items-start justify-between border-b-2 border-slate-800 dark:border-dark-outline-variant pb-3">
                <div>
                  <h2 className="font-title text-[17px] font-bold">گواهی تاییدیه مانده حساب طرف‌حساب</h2>
                  <p className="text-[11.5px] text-slate-600 dark:text-dark-on-surface-variant">{companyName}</p>
                </div>
                <div className="text-end text-[11px] font-mono">
                  <div>تاریخ صدور: {getTodayShamsi()}</div>
                  <div>کد تفصیلی: <strong>{p.code}</strong></div>
                </div>
              </div>
              <p className="leading-relaxed text-[12px]">
                بدین‌وسیله گواهی می‌شود مطابق دفاتر مالی <strong>{companyName}</strong>، خلاصه وضعیت حساب فی‌مابین با{' '}
                <strong>{p.name}</strong> (شناسه ملی: <span className="font-mono">{p.nationalId || 'ثبت‌نشده'}</span> / کد اقتصادی:{' '}
                <span className="font-mono">{p.economicCode || 'ثبت‌نشده'}</span>) تا تاریخ{' '}
                <strong>{getTodayShamsi()}</strong> به شرح زیر است:
              </p>
              <div className="rounded-xl border border-slate-300 dark:border-dark-outline-variant overflow-hidden">
                <table className="w-full text-right text-[12px]">
                  <tbody className="divide-y divide-slate-200 dark:divide-dark-outline-variant">
                    <tr className="bg-slate-50 dark:bg-dark-surface-container">
                      <td className="px-3.5 py-2 font-semibold">مانده اول دوره</td>
                      <td className="px-3.5 py-2 text-end font-mono tabular-nums">{formatMoney(p.openingBalance, currencyUnit)}</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 font-semibold">جمع فروش / صورتحساب‌های صادرشده</td>
                      <td className="px-3.5 py-2 text-end font-mono tabular-nums">{formatMoney(summary.totalSalesIrr, currencyUnit)}</td>
                    </tr>
                    <tr className="bg-slate-50 dark:bg-dark-surface-container">
                      <td className="px-3.5 py-2 font-semibold">جمع دریافت‌ها و تسویه‌ها</td>
                      <td className="px-3.5 py-2 text-end font-mono tabular-nums">{formatMoney(settledPaymentsIrr, currencyUnit)}</td>
                    </tr>
                    <tr className="bg-emerald-50/80 dark:bg-emerald-950/30 font-bold text-[13.5px]">
                      <td className="px-3.5 py-2.5">مانده نهایی ({closingIrr === 0 ? 'تسویه' : closingIrr > 0 ? 'بدهکار' : 'بستانکار'})</td>
                      <td className="px-3.5 py-2.5 text-end font-mono tabular-nums">{formatMoney(Math.abs(closingIrr), currencyUnit)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-dark-surface-container border border-slate-200 dark:border-dark-outline-variant text-[11.5px]">
                مبلغ مانده به حروف: <strong>{numberToPersianWords(Math.abs(closingIrr), 'IRR')}</strong>{' '}
                {closingIrr === 0 ? '' : closingIrr > 0 ? '(بدهکار)' : '(بستانکار)'}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-dark-on-surface-variant leading-relaxed">
                خواهشمند است در صورت تایید مانده فوق، ذیل این گواهی را مهر و امضاء فرموده و جهت تکمیل پرونده حسابرسی اعاده نمایید.
              </p>
              <div className="grid grid-cols-2 gap-8 pt-6 text-center text-[11.5px]">
                <div className="border-t border-dashed border-slate-400 pt-2">
                  مهر و امضاء مدیر مالی / {companyName}
                </div>
                <div className="border-t border-dashed border-slate-400 pt-2">
                  مهر و امضاء تاییدکننده / {p.name}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 no-print">
                <button
                  type="button"
                  onClick={() => setConfirmPartyId(null)}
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
      <QuickPeekCard
        open={Boolean(quickPeekParty)}
        title={quickPeekParty?.party.name ?? ''}
        subtitle={quickPeekParty ? `${PARTY_TYPE_LABELS[quickPeekParty.party.partyType]} · کد ${toPersianDigits(quickPeekParty.party.code)}` : undefined}
        badge={quickPeekParty?.party.status}
        badgeTone={quickPeekParty?.party.status === 'فعال' ? 'success' : 'warning'}
        fields={
          quickPeekParty
            ? [
                { label: 'مانده خالص', value: formatMoney(quickPeekParty.netBalanceIrr, currencyUnit), tone: quickPeekParty.netBalanceIrr > 0 ? 'danger' : 'success' },
                { label: 'سقف اعتبار', value: formatMoney(quickPeekParty.party.creditLimit, currencyUnit) },
                { label: 'مجموع فروش', value: formatMoney(quickPeekParty.totalSalesIrr, currencyUnit), tone: 'accent' },
                { label: 'تعداد فاکتور', value: `${toPersianDigits(quickPeekParty.invoiceCount)} فقره` },
                { label: 'تلفن / موبایل', value: quickPeekParty.party.phone || '—', mono: true },
                { label: 'شهر', value: quickPeekParty.party.city || '—' },
              ]
            : []
        }
        onClose={() => setQuickPeekParty(null)}
        onOpenFull={quickPeekParty ? () => setInspectedPartyId(quickPeekParty.party.id) : undefined}
        fullLabel="مشاهده پرونده طرف‌حساب"
      />
      <MobileTableStatusBar count={filtered.length} label="طرف‌حساب" />
    </div>
  );
};
