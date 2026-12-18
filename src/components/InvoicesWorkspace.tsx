import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  calculateInvoiceTotals,
  computeAgingBreakdown,
  CURRENCY_META,
  filterAndSortInvoices,
  formatMoney,
  generateNextInvoiceNumber,
  getTodayShamsi,
  INVOICE_TYPE_LABELS,
  numberToPersianWords,
  toPersianDigits,
} from '../data/accountingData';
import { downloadCsvFile } from '../data/exportUtils';
import { linkPurchaseInvoiceToOrder } from '../data/purchaseInvoiceReconciliation';
import type { PurchaseOrderRecord } from '../data/purchaseOrders';
import { MOADIAN_PATTERN_LABELS, PRICE_TIER_LABELS } from '../data/enterpriseEngines';
import { loadStored, saveStored, STORAGE_KEYS } from '../data/storage';
import { isEditableTarget, useHardwareBarcodeScanner } from '../hooks/useAccountingShortcuts';
import { LiveTableTotalsBar, TableColumnCustomizer } from './ParityOverlays';
import {
  AccountNode,
  AgingBucketKey,
  ColumnPreferenceMap,
  CostCenterRecord,
  CurrencyRate,
  CurrencyUnit,
  ForeignCurrencyCode,
  InventoryItem,
  InvoicePrintSettings,
  InvoiceRecord,
  InvoiceItem,
  InvoiceSortField,
  InvoiceStatus,
  InvoiceType,
  InvoiceUnitMode,
  MoadianInvoiceType,
  MoadianPatternKey,
  PartyRecord,
  PriceTierKey,
  RbacPermissions,
  SavedInvoiceFilterPreset,
} from '../types';

interface InvoicesWorkspaceProps {
  invoices: InvoiceRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  inventory: InventoryItem[];
  accounts: AccountNode[];
  parties: PartyRecord[];
  costCenters: CostCenterRecord[];
  currencies: CurrencyRate[];
  currencyUnit: CurrencyUnit;
  invoiceSettings: InvoicePrintSettings;
  onChangeUnitDisplayMode: (mode: InvoiceUnitMode) => void;
  permissions: RbacPermissions;
  savedPresets: SavedInvoiceFilterPreset[];
  onSavePresets: (next: SavedInvoiceFilterPreset[]) => void;
  pinnedIds: string[];
  onTogglePin: (id: string) => void;
  onAddInvoice: (invoice: InvoiceRecord) => void;
  onUpdateInvoiceStatus: (id: string, status: InvoiceStatus) => void;
  onBulkUpdateStatus: (ids: string[], status: InvoiceStatus) => void;
  onMixedSettleInvoice: (id: string, cashIrr: number, bankIrr: number, chequeIrr: number, chequeDetails?: { chequeNumber: string; bank: string; dueDate: string }, bankAccountCode?: string) => boolean;
  onConvertProformaToSale: (inv: InvoiceRecord) => void;
  onCreateCorrectiveInvoice: (inv: InvoiceRecord) => void;
  onPrintInvoice: (invoice: InvoiceRecord) => void;
  onSendToCustomer: (invoice: InvoiceRecord) => void;
  onOpenInvoiceSettings: () => void;
  openComposerSignal?: number;
  composerSignalType?: 'sale' | 'purchase';
}

const INVOICE_TYPES: ('all' | InvoiceType)[] = [
  'all',
  'sale',
  'purchase',
  'proforma',
  'sale_return',
  'purchase_return',
  'waste',
];

const INVOICE_STATUS_OPTIONS: ('همه' | InvoiceStatus)[] = [
  'همه',
  'تایید شده',
  'ارسال شده',
  'در انتظار تایید',
  'نیازمند اقدام',
  'تسویه شده',
  'پیش‌نویس',
  'ابطال‌شده',
];

export const InvoicesWorkspace: React.FC<InvoicesWorkspaceProps> = ({
  invoices,
  purchaseOrders,
  inventory,
  accounts,
  parties,
  costCenters,
  currencies,
  currencyUnit,
  invoiceSettings,
  onChangeUnitDisplayMode,
  permissions,
  savedPresets,
  onSavePresets,
  pinnedIds,
  onTogglePin,
  onAddInvoice,
  onBulkUpdateStatus,
  onMixedSettleInvoice,
  onConvertProformaToSale,
  onCreateCorrectiveInvoice,
  onPrintInvoice,
  onSendToCustomer,
  onOpenInvoiceSettings,
  openComposerSignal = 0,
  composerSignalType = 'sale',
}) => {
  const [filterType, setFilterType] = useState<'all' | InvoiceType>('all');
  const [statusFilter, setStatusFilter] = useState<string>('همه');
  const [searchScope, setSearchScope] = useState<'all' | 'partyName' | 'invoiceNumber'>('all');
  const [tableQuickFilter, setTableQuickFilter] = useState('');
  const [onlyNeedsAction, setOnlyNeedsAction] = useState(false);
  const [onlyCreditOpen, setOnlyCreditOpen] = useState(false);
  const [onlyFx, setOnlyFx] = useState(false);
  const [onlyReserved, setOnlyReserved] = useState(false);
  const [agingBucket, setAgingBucket] = useState<AgingBucketKey>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortField, setSortField] = useState<InvoiceSortField | null>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inspectedInvoice, setInspectedInvoice] = useState<InvoiceRecord | null>(null);
  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [showPresetCreator, setShowPresetCreator] = useState(false);

  // Advanced Parity Modals (Mixed Settle F9, Consolidated Statement, Split Compare, Inline OCR)
  const [mixedSettleTarget, setMixedSettleTarget] = useState<InvoiceRecord | null>(null);
  const [mixCash, setMixCash] = useState('0');
  const [mixBank, setMixBank] = useState('0');
  const [mixBankAccountCode, setMixBankAccountCode] = useState('');
  const bankAccounts = accounts.filter((account) => account.level === 'moein' && account.code.startsWith('102'));

  const [mixCheque, setMixCheque] = useState('0');
  const [mixChequeNumber, setMixChequeNumber] = useState('');
  const [mixChequeBank, setMixChequeBank] = useState('');
  const [mixChequeDueDate, setMixChequeDueDate] = useState('');
  const mixedSettlementTotal = Math.max(0, Number(mixCash) || 0) + Math.max(0, Number(mixBank) || 0) + Math.max(0, Number(mixCheque) || 0);
  const mixedChequeAmount = Math.max(0, Number(mixCheque) || 0);
  const mixedChequeDetailsValid = mixedChequeAmount === 0 || (!!mixChequeNumber.trim() && !!mixChequeBank.trim() && /^[0-9۰-۹٠-٩]{4}\/[0-9۰-۹٠-٩]{2}\/[0-9۰-۹٠-٩]{2}$/.test(mixChequeDueDate.trim()));
  const mixedSettlementValid = !!mixedSettleTarget && mixedSettlementTotal > 0 && mixedSettlementTotal <= mixedSettleTarget.creditAmount && mixedChequeDetailsValid && (Number(mixBank) <= 0 || !!mixBankAccountCode);
  const [consolidatedOpen, setConsolidatedOpen] = useState(false);
  const [consolidatedParty, setConsolidatedParty] = useState(parties[0]?.name ?? '');
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState(invoices[0]?.id ?? '');
  const [compareRightId, setCompareRightId] = useState(invoices[1]?.id ?? invoices[0]?.id ?? '');
  const [ocrInlineLoading, setOcrInlineLoading] = useState(false);
  const [ocrInlineStatus, setOcrInlineStatus] = useState('');

  // New Invoice Composer Modal State
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerZenMode, setComposerZenMode] = useState(false);
  const [confirmDiscardComposer, setConfirmDiscardComposer] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [colPrefs, setColPrefs] = useState<Record<string, boolean>>(() => {
    const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
    return all.invoices ?? { date: true, creditAmount: true, status: true };
  });

  const toggleCol = (key: string) => {
    setColPrefs((prev) => {
      const next = { ...prev, [key]: prev[key] === false };
      const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
      saveStored(STORAGE_KEYS.columnPrefs, { ...all, invoices: next });
      return next;
    });
  };

  const [lastSignal, setLastSignal] = useState(openComposerSignal);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [newType, setNewType] = useState<InvoiceType>('sale');
  const [newPurchaseOrderId, setNewPurchaseOrderId] = useState('');
  const [newSourceInvoiceId, setNewSourceInvoiceId] = useState('');
  const [newSourceLineId, setNewSourceLineId] = useState('');
  if (openComposerSignal !== lastSignal) {
    setLastSignal(openComposerSignal);
    if (openComposerSignal > 0) {
      setNewType(composerSignalType);
      setNewPurchaseOrderId('');
      setComposerOpen(true);
    }
  }
  const [newPriceTier, setNewPriceTier] = useState<PriceTierKey>('wholesale');
  const [newMoadianType, setNewMoadianType] = useState<MoadianInvoiceType>('type1');
  const [newMoadianPattern, setNewMoadianPattern] = useState<MoadianPatternKey>('1_sale');
  const [newCostCenter, setNewCostCenter] = useState(costCenters[0]?.name ?? 'فروش تهران');
  const [newBrokerName, setNewBrokerName] = useState('');
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyEmail, setNewPartyEmail] = useState('');
  const [newWarehouse, setNewWarehouse] = useState('انبار مرکزی FIFO');
  const [newDate, setNewDate] = useState(() => getTodayShamsi());
  const [newDueDate, setNewDueDate] = useState('۱۴۰۴/۱۰/۲۸');
  const [newCurrency, setNewCurrency] = useState<ForeignCurrencyCode>(invoiceSettings.defaultCurrency);
  const [newProductName, setNewProductName] = useState('');
  const [newQty, setNewQty] = useState('100');
  const [newCartons, setNewCartons] = useState('4');
  const [newBobbins, setNewBobbins] = useState('48');
  const [newUnitPrice, setNewUnitPrice] = useState('250000');
  const [newDiscountPct, setNewDiscountPct] = useState(String(invoiceSettings.defaultDiscountPct));
  const [newVatPct, setNewVatPct] = useState(String(invoiceSettings.defaultVatRate));
  const [newPaymentTerms, setNewPaymentTerms] = useState(invoiceSettings.defaultPaymentTerms);
  const [formError, setFormError] = useState('');
  const [invoiceImportOpen, setInvoiceImportOpen] = useState(false);
  const [invoiceImportRows, setInvoiceImportRows] = useState<Record<string, unknown>[]>([]);
  const [invoiceImportHeaders, setInvoiceImportHeaders] = useState<string[]>([]);
  const [invoiceImportMap, setInvoiceImportMap] = useState<Record<string, string>>({});
  const [invoiceImportFile, setInvoiceImportFile] = useState('');
  const [invoiceImportError, setInvoiceImportError] = useState('');



  const invoiceImportFields = [
    {key:'invoiceNumber',label:'شماره فاکتور',aliases:['invoice number','invoicenumber','شماره فاکتور','شماره سند','شماره']},
    {key:'date',label:'تاریخ',aliases:['date','تاریخ','تاریخ فاکتور']},
    {key:'dueDate',label:'سررسید',aliases:['due date','duedate','سررسید','تاریخ سررسید']},
    {key:'type',label:'نوع فاکتور',aliases:['type','invoice type','نوع','نوع فاکتور']},
    {key:'party',label:'کد / نام طرف‌حساب',aliases:['party','party name','customer','vendor','طرف حساب','طرف‌حساب','نام مشتری','نام تامین کننده','نام تأمین‌کننده','کد طرف حساب']},
    {key:'sku',label:'کد کالا',aliases:['sku','کد کالا','کد محصول','بارکد']},
    {key:'product',label:'شرح کالا',aliases:['product','product name','item','شرح کالا','نام کالا','شرح']},
    {key:'qty',label:'مقدار',aliases:['qty','quantity','مقدار','تعداد','وزن']},
    {key:'unit',label:'واحد',aliases:['unit','واحد']},
    {key:'price',label:'قیمت واحد',aliases:['unit price','price','قیمت','قیمت واحد','نرخ']},
    {key:'discount',label:'تخفیف درصدی',aliases:['discount','discount pct','تخفیف','درصد تخفیف']},
    {key:'vat',label:'مالیات درصدی',aliases:['vat','vat pct','tax','مالیات','درصد مالیات','ارزش افزوده']},
    {key:'notes',label:'توضیحات',aliases:['notes','description','یادداشت','توضیحات']},
  ];
  const normalizeInvoiceImportHeader = (v:string) => v.toLowerCase().replace(/[ي]/g,'ی').replace(/[ك]/g,'ک').replace(/[\u200c\s_\-]/g,'').trim();
  const parseInvoiceImportNumber = (v:unknown) => {
    const raw=String(v??'').replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[,،]/g,'').trim();
    const n=Number(raw); return Number.isFinite(n)?n:NaN;
  };
  const invoiceImportGroups = useMemo(() => {
    const groups=new Map<string,{invoiceNumber:string;date:string;dueDate:string;type:InvoiceType;party:PartyRecord|null;notes:string;items:InvoiceItem[];invalid:boolean}>();
    invoiceImportRows.forEach((row,index)=>{
      const cell=(key:string)=>String(row[invoiceImportMap[key]??'']??'').trim();
      const invoiceNumber=cell('invoiceNumber');
      const partyText=cell('party');
      const party=parties.find(p=>p.code.trim()===partyText || p.name.trim().toLowerCase()===partyText.toLowerCase())??null;
      const sku=cell('sku');
      const productText=cell('product');
      const item=inventory.find(p=>sku ? p.sku.trim().toLowerCase()===sku.toLowerCase() : (productText && p.name.trim().toLowerCase()===productText.toLowerCase()))??null;
      const qty=parseInvoiceImportNumber(row[invoiceImportMap.qty??'']);
      const price=parseInvoiceImportNumber(row[invoiceImportMap.price??'']);
      const discount=parseInvoiceImportNumber(row[invoiceImportMap.discount??'']||0);
      const vat=parseInvoiceImportNumber(row[invoiceImportMap.vat??'']||0);
      const rawType=cell('type').toLowerCase();
      const type:InvoiceType=rawType.includes('برگشت خرید')||rawType.includes('purchase_return')?'purchase_return':rawType.includes('برگشت فروش')||rawType.includes('sale_return')?'sale_return':rawType.includes('پیش')||rawType.includes('proforma')?'proforma':rawType.includes('خرید')||rawType.includes('purchase')?'purchase':'sale';
      const valid=!!invoiceNumber && !!cell('date') && !!party && !!item && Number.isFinite(qty) && qty>0 && Number.isFinite(price) && price>0 && Number.isFinite(discount) && discount>=0 && discount<=100 && Number.isFinite(vat) && vat>=0 && vat<=100;
      const itemSubtotal=Number.isFinite(qty)&&Number.isFinite(price)?qty*price:0;
      const itemDiscount=itemSubtotal*(Number.isFinite(discount)?discount:0)/100;
      const taxable=itemSubtotal-itemDiscount;
      const lineTotal=Math.round(taxable*(1+(Number.isFinite(vat)?vat:0)/100));
      const invoiceItem:InvoiceItem={id:`import-line-${index}`,sku:item?.sku??sku,productName:item?.name??productText,lotNumber:item?.lotNumber,quantity:qty,unit:cell('unit')||item?.unit||'عدد',unitPrice:price,discountPct:discount,vatPct:vat,lineTotal};
      const current=groups.get(invoiceNumber);
      if(current){current.items.push(invoiceItem);current.invalid ||= !valid || current.party?.id!==party?.id || current.type!==type || current.date!==cell('date');}
      else groups.set(invoiceNumber,{invoiceNumber,date:cell('date'),dueDate:cell('dueDate')||cell('date'),type,party,notes:cell('notes'),items:[invoiceItem],invalid:!valid});
    });
    const validInvoices:InvoiceRecord[]=[];
    let invalidCount=0,duplicateCount=0;
    groups.forEach(group=>{
      const duplicate=invoices.some(inv=>inv.invoiceNumber.trim().toLowerCase()===group.invoiceNumber.trim().toLowerCase());
      if(group.invalid || !group.party || !group.items.length || duplicate){invalidCount++;if(duplicate)duplicateCount++;return;}
      const subtotal=group.items.reduce((s,i)=>s+i.quantity*i.unitPrice,0);
      const discountAmount=group.items.reduce((s,i)=>s+i.quantity*i.unitPrice*i.discountPct/100,0);
      const vatAmount=group.items.reduce((s,i)=>s+(i.quantity*i.unitPrice-i.quantity*i.unitPrice*i.discountPct/100)*i.vatPct/100,0);
      const amount=group.items.reduce((s,i)=>s+i.lineTotal,0);
      validInvoices.push({
        id:`import-invoice-${group.invoiceNumber}`,invoiceNumber:group.invoiceNumber,invoiceType:group.type,
        partyName:group.party.name,partyCode:group.party.code,partyPhone:group.party.phone,partyEmail:group.party.email,partyNationalId:group.party.nationalId,
        warehouse:group.items[0]?.sku?inventory.find(i=>i.sku===group.items[0].sku)?.warehouse??'انبار مرکزی FIFO':'انبار مرکزی FIFO',
        date:group.date,dueDate:group.dueDate,subtotal,discountAmount,vatAmount,amount,paidAmount:0,creditAmount:amount,
        currencyCode:'IRR',exchangeRate:1,daysOverdue:0,status:'پیش‌نویس',paymentTerms:'نقدی',notes:group.notes,items:group.items,
      });
    });
    return {validInvoices,invalidCount,duplicateCount,total:groups.size};
  },[invoiceImportRows,invoiceImportMap,parties,inventory,invoices]);
  const readInvoiceImportFile=async(file?:File)=>{
    if(!file)return;
    try{
      setInvoiceImportError('');
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
      const sheet=wb.Sheets[wb.SheetNames[0]];
      if(!sheet)throw new Error('برگه‌ای در فایل وجود ندارد.');
      const rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:''});
      if(!rows.length)throw new Error('فایل ردیف داده ندارد.');
      const headers=Object.keys(rows[0]),map:Record<string,string>={};
      invoiceImportFields.forEach(field=>{const match=headers.find(h=>field.aliases.some(a=>normalizeInvoiceImportHeader(a)===normalizeInvoiceImportHeader(h)));if(match)map[field.key]=match;});
      for(const key of ['invoiceNumber','date','party','sku','qty','price'])if(!map[key])throw new Error('ستون‌های شماره فاکتور، تاریخ، طرف‌حساب، کد کالا، مقدار و قیمت واحد الزامی‌اند.');
      setInvoiceImportRows(rows);setInvoiceImportHeaders(headers);setInvoiceImportMap(map);setInvoiceImportFile(file.name);
    }catch(error){setInvoiceImportError(error instanceof Error?error.message:'خواندن فایل ناموفق بود.');setInvoiceImportRows([]);setInvoiceImportHeaders([]);setInvoiceImportFile('');}
  };
  const commitInvoiceImport=()=>{
    if(!invoiceImportGroups.validInvoices.length)return;
    invoiceImportGroups.validInvoices.forEach(onAddInvoice);
    setInvoiceImportOpen(false);setInvoiceImportRows([]);setInvoiceImportHeaders([]);setInvoiceImportMap({});setInvoiceImportFile('');
  };

  const agingBreakdown = useMemo(() => computeAgingBreakdown(invoices), [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = tableQuickFilter.trim().toLowerCase();
    const base = filterAndSortInvoices(invoices, {
      search: searchScope === 'all' ? tableQuickFilter : '',
      filterType,
      statusFilter,
      onlyNeedsAction,
      onlyCreditOpen,
      onlyFx,
      agingBucket,
      dateFrom,
      dateTo,
      sortField,
      sortDir,
    });
    const scoped = base.filter((inv) => {
      if (onlyReserved && !inv.isReserved) return false;
      if (q && searchScope === 'partyName') {
        return inv.partyName.toLowerCase().includes(q);
      }
      if (q && searchScope === 'invoiceNumber') {
        return inv.invoiceNumber.toLowerCase().includes(q);
      }
      return true;
    });
    const pinSet = new Set(pinnedIds);
    return [...scoped].sort((a, b) => Number(pinSet.has(b.id)) - Number(pinSet.has(a.id)));
  }, [
    invoices,
    tableQuickFilter,
    searchScope,
    filterType,
    statusFilter,
    onlyNeedsAction,
    onlyCreditOpen,
    onlyFx,
    onlyReserved,
    agingBucket,
    dateFrom,
    dateTo,
    sortField,
    sortDir,
    pinnedIds,
  ]);

  const hasActiveFilters =
    filterType !== 'all' ||
    statusFilter !== 'همه' ||
    Boolean(tableQuickFilter.trim()) ||
    onlyNeedsAction ||
    onlyCreditOpen ||
    onlyFx ||
    onlyReserved ||
    agingBucket !== 'all' ||
    Boolean(dateFrom.trim()) ||
    Boolean(dateTo.trim());

  const resetAllTableFilters = () => {
    setFilterType('all');
    setStatusFilter('همه');
    setTableQuickFilter('');
    setOnlyNeedsAction(false);
    setOnlyCreditOpen(false);
    setOnlyFx(false);
    setOnlyReserved(false);
    setAgingBucket('all');
    setDateFrom('');
    setDateTo('');
    setSortField('date');
    setSortDir('desc');
  };

  const applySavedPreset = (preset: SavedInvoiceFilterPreset) => {
    setFilterType(preset.filterType);
    setTableQuickFilter(preset.quickFilter);
    setOnlyNeedsAction(preset.onlyNeedsAction);
    setOnlyCreditOpen(preset.onlyCreditOpen);
    setOnlyFx(preset.onlyFx);
    setAgingBucket(preset.agingBucket);
  };

  const handleSaveCurrentPreset = () => {
    const label = newPresetLabel.trim();
    if (!label) return;
    const next: SavedInvoiceFilterPreset = {
      id: `preset-${Date.now()}`,
      label,
      filterType,
      quickFilter: tableQuickFilter,
      onlyNeedsAction,
      onlyCreditOpen,
      onlyFx,
      agingBucket,
    };
    onSavePresets([...savedPresets, next]);
    setNewPresetLabel('');
    setShowPresetCreator(false);
  };

  const toggleSortField = (field: InvoiceSortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDir(field === 'partyName' || field === 'invoiceNumber' ? 'asc' : 'desc');
    } else {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredInvoices.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredInvoices.map((i) => i.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const totalOpenAmount = filteredInvoices
    .filter((i) => i.status !== 'تسویه شده' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.creditAmount, 0);

  const selectedCurrencyRate =
    newCurrency === 'IRR'
      ? 1
      : currencies.find((c) => c.code === newCurrency)?.rateToIrr ?? 685_000;

  const composerTotals = useMemo(() => {
    const q = Number(newQty) || 0;
    const p = Number(newUnitPrice) || 0;
    const d = Number(newDiscountPct) || 0;
    const v = Number(newVatPct) || 0;
    return calculateInvoiceTotals({
      items: [{ quantity: q, unitPrice: p, discountPct: d, vatPct: v }],
      vatRateOverridePct: v,
      exchangeRate: selectedCurrencyRate,
    });
  }, [newQty, newUnitPrice, newDiscountPct, newVatPct, selectedCurrencyRate]);

  const applyBarcodeOrProduct = (codeQuery: string) => {
    const q = codeQuery.trim().toLowerCase();
    if (!q) return;
    const match = inventory.find(
      (it) =>
        it.sku.toLowerCase() === q ||
        (it.barcode ?? '').toLowerCase() === q ||
        it.name.toLowerCase().includes(q)
    );
    if (!match) return;
    setNewProductName(match.name);
    const tierPrice =
      newPriceTier === 'vip'
        ? match.salePriceVip
        : newPriceTier === 'retail'
        ? match.salePriceRetail
        : newPriceTier === 'partner'
        ? match.salePricePartner
        : match.salePriceWholesale;
    setNewUnitPrice(String(tierPrice ?? Math.round(match.fifoUnitCost * 1.25)));
    setBarcodeInput('');
  };

  useHardwareBarcodeScanner(composerOpen, (code) => {
    applyBarcodeOrProduct(code);
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (composerOpen) {
        if (e.altKey && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          setComposerZenMode((v) => !v);
        }
        return;
      }
      if (isEditableTarget(e.target)) return;
      if (e.key === '/' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'n' && permissions.canIssueInvoice) {
        e.preventDefault();
        setComposerOpen(true);
      } else if (e.key === 'F9' && permissions.canIssueInvoice) {
        const candidate =
          filteredInvoices.find((i) => selectedIds.includes(i.id) && i.invoiceType === 'sale' && !['تسویه شده', 'پیش‌نویس', 'ابطال‌شده'].includes(i.status)) ??
          filteredInvoices.find((i) => i.invoiceType === 'sale' && !['تسویه شده', 'پیش‌نویس', 'ابطال‌شده'].includes(i.status));
        if (candidate) {
          e.preventDefault();
          e.stopPropagation();
          setMixedSettleTarget(candidate);
          setMixCash(String(candidate.creditAmount));
          setMixBank('0');
          setMixBankAccountCode('');
          setMixCheque('0');
          setMixChequeNumber('');
          setMixChequeBank('');
          setMixChequeDueDate('');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [composerOpen, permissions.canIssueInvoice, filteredInvoices, selectedIds]);

  const submitInvoiceRecord = (asReserve: boolean) => {
    if (!newPartyName.trim() || !newProductName.trim()) {
      setFormError('نام طرف‌حساب و شرح کالا الزامی است.');
      return;
    }
    const selectedProduct = inventory.find((item) => item.name.trim().toLowerCase() === newProductName.trim().toLowerCase() && item.warehouse === newWarehouse);
    if (!selectedProduct) {
      setFormError('کالای انتخاب‌شده با نام و انبار مشخص‌شده در فهرست کالاها پیدا نشد. ابتدا کالا را از فهرست یا بارکد انتخاب کنید.');
      return;
    }
    const isReturn = newType === 'sale_return' || newType === 'purchase_return';
    const sourceInvoice = isReturn ? invoices.find((entry) =>
      entry.id === newSourceInvoiceId &&
      entry.invoiceType === (newType === 'sale_return' ? 'sale' : 'purchase') &&
      entry.stockPosted
    ) : undefined;
    const sourceLine = sourceInvoice?.items.find((entry) => entry.id === newSourceLineId && entry.sku === selectedProduct.sku);
    if (isReturn && (!sourceInvoice || !sourceLine)) {
      setFormError('برای برگشت، فاکتور مبدأ ثبت‌شده و ردیف کالای متناظر را انتخاب کنید.');
      return;
    }
    const qty = Number(newQty);
    const price = Number(newUnitPrice);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) {
      setFormError('مقدار و قیمت واحد باید بزرگتر از صفر باشند.');
      return;
    }

    const prefix =
      newType === 'proforma'
        ? 'PRF-1404-'
        : newType === 'sale_return' || newType === 'purchase_return'
        ? 'RET-1404-'
        : invoiceSettings.invoicePrefix;
    const nextNumber = generateNextInvoiceNumber(prefix, invoiceSettings.nextInvoiceSeq + invoices.length);

    const created: InvoiceRecord = {
      id: `inv-${Date.now()}`,
      invoiceNumber: nextNumber,
      moadianTaxId: `A14040928${1000 + invoices.length}`,
      moadianType: newMoadianType,
      moadianPattern: newMoadianPattern,
      priceTier: newPriceTier,
      costCenter: newCostCenter,
      brokerName: newBrokerName.trim() || undefined,
      isReserved: asReserve,
      invoiceType: newType,
      sourceInvoiceId: sourceInvoice?.id,
      partyName: newPartyName.trim(),
      partyPhone: newPartyPhone.trim() || undefined,
      partyEmail: newPartyEmail.trim() || undefined,
      warehouse: newWarehouse,
      date: newDate.trim() || getTodayShamsi(),
      dueDate: newDueDate.trim() || '۱۴۰۴/۱۰/۲۸',
      subtotal: composerTotals.subtotal,
      discountAmount: composerTotals.discountAmount,
      vatAmount: composerTotals.vatAmount,
      amount: composerTotals.grandTotal,
      paidAmount: 0,
      creditAmount: composerTotals.grandTotal,
      currencyCode: newCurrency,
      exchangeRate: selectedCurrencyRate,
      foreignAmount: composerTotals.foreignAmount,
      daysOverdue: 0,
      status: asReserve || newType === 'proforma' ? 'پیش‌نویس' : 'در انتظار تایید',
      paymentTerms: newPaymentTerms,
      items: [
        {
          id: `it-${Date.now()}`,
          sku: selectedProduct.sku,
          sourceLineId: sourceLine?.id,
          productName: selectedProduct.name,
          lotNumber: selectedProduct.lotNumber,
          cartonCount: Math.max(1, Number(newCartons) || Math.round(qty / 20)),
          bobbinCount: Math.max(0, Number(newBobbins) || 0),
          quantity: qty,
          unit: 'کیلوگرم',
          unitPrice: price,
          discountPct: Number(newDiscountPct) || 0,
          vatPct: Number(newVatPct) || 0,
          lineTotal: composerTotals.grandTotal,
        },
      ],
    };

    let invoiceToSave = created;
    if (newType === 'purchase' && newPurchaseOrderId) {
      const order = purchaseOrders.find((candidate) => candidate.id === newPurchaseOrderId);
      const supplierParty = order?.supplierPartyId
        ? parties.find((party) => party.id === order.supplierPartyId)
        : undefined;
      if (!order || !supplierParty) {
        setFormError('سفارش یا طرف‌حساب تأمین‌کننده برای تطبیق پیدا نشد.');
        return;
      }
      invoiceToSave = {
        ...created,
        partyCode: supplierParty.code,
      };
      try {
        invoiceToSave = linkPurchaseInvoiceToOrder({
          order,
          invoice: invoiceToSave,
          existingInvoices: invoices,
          supplierParty,
        });
      } catch (error) {
        setFormError(error instanceof Error ? error.message : 'تطبیق فاکتور با سفارش خرید ناموفق بود.');
        return;
      }
    }

    onAddInvoice(invoiceToSave);
    setComposerOpen(false);
    setFormError('');
    setNewPartyName('');
    setNewProductName('');
    setNewPurchaseOrderId('');
  };

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    submitInvoiceRecord(false);
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Header + AR Aging Summary */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
              مدیریت فاکتورها، پیش‌فاکتورها و تعهدات طرف‌حساب
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              نمایش {toPersianDigits(filteredInvoices.length)} فاکتور از {toPersianDigits(invoices.length)} · مانده اعتباری باز:{' '}
              <span className="font-bold sensitive-money">{formatMoney(totalOpenAmount, currencyUnit)}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TableColumnCustomizer
              columns={[
                { key: 'date', label: 'تاریخ / سررسید' },
                { key: 'creditAmount', label: 'مانده باز' },
                { key: 'status', label: 'وضعیت' },
              ]}
              visibleMap={colPrefs}
              onToggleColumn={toggleCol}
              onResetDefaults={() => {
                const def = { date: true, creditAmount: true, status: true };
                setColPrefs(def);
                const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
                saveStored(STORAGE_KEYS.columnPrefs, { ...all, invoices: def });
              }}
            />
            <select
              aria-label="تغییر حالت ۱/۲/۳ واحدی فاکتور"
              value={invoiceSettings.unitDisplayMode}
              onChange={(e) => onChangeUnitDisplayMode(e.target.value as InvoiceUnitMode)}
              className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium"
            >
              <option value="1_unit">حالت ۱ واحدی (وزن)</option>
              <option value="2_units">حالت ۲ واحدی (وزن + کارتن)</option>
              <option value="3_units">حالت ۳ واحدی (وزن + کارتن + بوبین)</option>
            </select>
            {permissions.canIssueInvoice && (
            <button type="button" onClick={()=>setInvoiceImportOpen(true)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium hover:border-light-primary cursor-pointer">
              <span className="material-symbols-outlined text-[15px]">upload_file</span> ورود گروهی فاکتورها
            </button>
            )}
            <button
              type="button"
              onClick={() => setConsolidatedOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium hover:border-light-primary cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">summarize</span>
              صورتحساب تجمیعی
            </button>
            <button
              type="button"
              onClick={() => setCompareModalOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium hover:border-light-primary cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">compare</span>
              مقایسه ۲ فاکتور
            </button>
            <button
              type="button"
              onClick={onOpenInvoiceSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-medium hover:border-light-primary cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                tune
              </span>
              تنظیمات قالب و شماره‌گذاری فاکتور
            </button>
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  'billion-hesab-invoices.csv',
                  ['شماره فاکتور', 'نوع', 'طرف‌حساب', 'تاریخ', 'سررسید', 'ارز', 'مبلغ کل', 'مانده باز', 'وضعیت'],
                  filteredInvoices.map((inv) => [
                    inv.invoiceNumber,
                    INVOICE_TYPE_LABELS[inv.invoiceType],
                    inv.partyName,
                    inv.date,
                    inv.dueDate,
                    inv.currencyCode,
                    inv.amount,
                    inv.creditAmount,
                    inv.status,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-medium cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                download
              </span>
              CSV
            </button>
            <button
              type="button"
              disabled={!permissions.canIssueInvoice}
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add
              </span>
              صدور فاکتور جدید
            </button>
          </div>
        </div>

        {/* Interactive AR Aging Breakdown Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          {agingBreakdown.map((b) => {
            const active = agingBucket === b.key;
            return (
              <button
                key={b.key}
                type="button"
                onClick={() => setAgingBucket(active ? 'all' : b.key)}
                className={`text-right rounded-xl p-2.5 border transition-all cursor-pointer ${
                  active
                    ? 'bg-light-primary/10 dark:bg-dark-primary-container/25 border-light-primary'
                    : 'bg-light-surface-container-low/55 dark:bg-dark-surface-container-low/65 border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/40'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-semibold">{b.label}</span>
                  <span className="font-bold tabular-nums">{toPersianDigits(b.count)} سند</span>
                </div>
                <div className="text-[12px] font-bold tabular-nums sensitive-money">
                  {formatMoney(b.amount, currencyUnit)}
                </div>
              </button>
            );
          })}
        </div>

        {/* Invoice Type Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          {INVOICE_TYPES.map((tp) => {
            const active = filterType === tp;
            return (
              <button
                key={tp}
                type="button"
                onClick={() => setFilterType(tp)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-light-primary dark:bg-dark-primary-container text-white'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {tp === 'all' ? 'همه فاکتورها' : INVOICE_TYPE_LABELS[tp]}
              </button>
            );
          })}
        </div>

        {/* Search, Scope, Status, Date Range, Sort & Saved Presets */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <div className="md:col-span-4 flex gap-1.5">
            <select
              aria-label="دامنه جستجو"
              value={searchScope}
              onChange={(e) => setSearchScope(e.target.value as 'all' | 'partyName' | 'invoiceNumber')}
              className="px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold shrink-0"
            >
              <option value="all">همه فیلدها</option>
              <option value="partyName">طرف‌حساب</option>
              <option value="invoiceNumber">شماره فاکتور</option>
            </select>
            <div className="relative flex-1">
              <span className="material-symbols-outlined text-[17px] text-light-on-surface-variant absolute top-2 start-2.5" aria-hidden="true">
                search
              </span>
              <input
                ref={searchInputRef}
                type="text"
                value={tableQuickFilter}
                onChange={(e) => setTableQuickFilter(e.target.value)}
                aria-label="جستجو در فاکتورها"
                placeholder="جستجو (کلید /) شماره فاکتور، مشتری، کد کالا..."
                className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="وضعیت فاکتور"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              {INVOICE_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st === 'همه' ? 'همه وضعیت‌ها' : st}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="از تاریخ شمسی"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              placeholder="از تاریخ: 1404/06/01"
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
            />
          </div>

          <div className="md:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="تا تاریخ شمسی"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              placeholder="تا تاریخ: 1404/09/30"
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="مرتب‌سازی فاکتورها"
              value={`${sortField ?? 'date'}:${sortDir}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split(':') as [InvoiceSortField, 'asc' | 'desc'];
                setSortField(f);
                setSortDir(d);
              }}
              className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              <option value="date:desc">جدیدترین تاریخ</option>
              <option value="date:asc">قدیمی‌ترین تاریخ</option>
              <option value="grandTotal:desc">بیشترین مبلغ کل</option>
              <option value="creditAmount:desc">بیشترین مانده باز</option>
              <option value="partyName:asc">نام طرف‌حساب (الف-ی)</option>
              <option value="invoiceNumber:asc">شماره فاکتور</option>
            </select>
          </div>
        </div>

        {/* Scope Toggles + Saved Filter Presets + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyNeedsAction((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyNeedsAction
                  ? 'bg-light-error-container text-light-on-error-container border-light-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              نیازمند اقدام / معوق
            </button>
            <button
              type="button"
              onClick={() => setOnlyCreditOpen((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyCreditOpen
                  ? 'bg-warning-container text-on-warning-container border-warning'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              اعتباری / سررسید باز
            </button>
            <button
              type="button"
              onClick={() => setOnlyFx((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyFx
                  ? 'bg-light-tertiary-container text-light-on-tertiary-container border-light-tertiary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              فاکتورهای ارزی (FX)
            </button>
            <button
              type="button"
              onClick={() => setOnlyReserved((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyReserved
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              صف رزرو موقت
            </button>

            <span className="text-light-outline mx-1">|</span>
            {savedPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applySavedPreset(preset)}
                className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary cursor-pointer"
              >
                ★ {preset.label}
              </button>
            ))}
            {showPresetCreator ? (
              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={newPresetLabel}
                  onChange={(e) => setNewPresetLabel(e.target.value)}
                  placeholder="نام پیش‌تنظیم..."
                  className="px-2 py-0.5 rounded border border-light-outline-variant bg-white dark:bg-dark-surface-container text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentPreset}
                  className="px-2 py-0.5 rounded bg-light-primary text-white font-semibold cursor-pointer"
                >
                  ذخیره
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowPresetCreator(true)}
                className="px-2 py-1 rounded-full text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
              >
                + ذخیره فیلتر فعلی
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllTableFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container font-semibold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px]">filter_alt_off</span>
              پاک کردن فیلترها
            </button>
          )}
        </div>

        {/* Multi-select Bulk Actions */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-light-primary/10 dark:bg-dark-primary-container/25 border border-light-primary/30 px-3 py-2 text-[12px]">
            <span className="font-bold">
              {toPersianDigits(selectedIds.length)} فاکتور انتخاب شده است
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onBulkUpdateStatus(selectedIds, 'ارسال شده');
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
              >
                ارسال گروهی به سامانه مودیان
              </button>
              <button
                type="button"
                onClick={() => {
                  onBulkUpdateStatus(selectedIds, 'تسویه شده');
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1 rounded-lg bg-success text-white text-[11px] font-semibold cursor-pointer"
              >
                ثبت تسویه گروهی
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2 py-1 text-[11px] underline cursor-pointer"
              >
                لغو انتخاب
              </button>
            </div>
          </div>
        )}
      </article>

      {/* Invoices Table + Optional Side Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        <article
          className={`${
            inspectedInvoice ? 'xl:col-span-8' : 'xl:col-span-12'
          } bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento overflow-x-auto`}
        >
          {filteredInvoices.length === 0 ? (
            <div className="py-10 text-center flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-[32px] text-light-on-surface-variant">
                receipt_long
              </span>
              <p className="text-[13px] font-semibold">فاکتوری با این فیلترها یافت نشد.</p>
              <button
                type="button"
                onClick={resetAllTableFilters}
                className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
              >
                پاک کردن فیلترها
              </button>
            </div>
          ) : (
            <table className="w-full text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <th className="py-2 px-2">
                    <input
                      type="checkbox"
                      aria-label="انتخاب همه فاکتورها"
                      checked={selectedIds.length === filteredInvoices.length && filteredInvoices.length > 0}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className="py-2 px-2">
                    <button type="button" onClick={() => toggleSortField('invoiceNumber')} className="hover:text-light-primary cursor-pointer font-bold">
                      شماره / نوع
                    </button>
                  </th>
                  <th className="py-2 px-2">
                    <button type="button" onClick={() => toggleSortField('partyName')} className="hover:text-light-primary cursor-pointer font-bold">
                      طرف‌حساب
                    </button>
                  </th>
                  {colPrefs.date !== false && (
                    <th className="py-2 px-2">
                      <button type="button" onClick={() => toggleSortField('date')} className="hover:text-light-primary cursor-pointer font-bold">
                        تاریخ / سررسید
                      </button>
                    </th>
                  )}
                  <th className="py-2 px-2 text-end">
                    <button type="button" onClick={() => toggleSortField('grandTotal')} className="hover:text-light-primary cursor-pointer font-bold">
                      مبلغ کل
                    </button>
                  </th>
                  {colPrefs.creditAmount !== false && (
                    <th className="py-2 px-2 text-end">
                      <button type="button" onClick={() => toggleSortField('creditAmount')} className="hover:text-light-primary cursor-pointer font-bold">
                        مانده باز
                      </button>
                    </th>
                  )}
                  {colPrefs.status !== false && <th className="py-2 px-2 text-center">وضعیت</th>}
                  <th className="py-2 px-2 text-end">چاپ · PDF · ارسال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredInvoices.map((inv) => (
                  <tr
                    key={inv.id}
                    className={`hover:bg-light-surface-container-low/65 dark:hover:bg-dark-surface-container/55 ${
                      inspectedInvoice?.id === inv.id ? 'bg-light-primary/5 dark:bg-dark-primary-container/15' : ''
                    }`}
                  >
                    <td className="py-2.5 px-2">
                      <input
                        type="checkbox"
                        aria-label={`انتخاب فاکتور ${inv.invoiceNumber}`}
                        checked={selectedIds.includes(inv.id)}
                        onChange={() => toggleSelectOne(inv.id)}
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <button
                        type="button"
                        onClick={() => setInspectedInvoice(inv)}
                        className="text-right cursor-pointer group"
                      >
                        <div className="font-mono font-bold text-light-tertiary dark:text-dark-tertiary group-hover:underline" dir="ltr">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {INVOICE_TYPE_LABELS[inv.invoiceType]}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold">{inv.partyName}</div>
                      <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {inv.warehouse}
                      </div>
                    </td>
                    {colPrefs.date !== false && (
                      <td className="py-2.5 px-2 tabular-nums">
                        <div>{inv.date}</div>
                        <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          سررسید: {inv.dueDate}
                        </div>
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      <div className="font-bold">{formatMoney(inv.amount, currencyUnit)}</div>
                      {inv.currencyCode !== 'IRR' && (
                        <div className="text-[10.5px] font-mono text-light-tertiary dark:text-dark-tertiary" dir="ltr">
                          {inv.foreignAmount} {inv.currencyCode}
                        </div>
                      )}
                    </td>
                    {colPrefs.creditAmount !== false && (
                      <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                        {inv.creditAmount > 0 ? formatMoney(inv.creditAmount, currencyUnit) : 'تسویه'}
                      </td>
                    )}
                    {colPrefs.status !== false && (
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            inv.status === 'تسویه شده' || inv.status === 'تایید شده'
                              ? 'bg-success-container text-on-success-container'
                              : inv.status === 'نیازمند اقدام' || inv.status === 'ابطال‌شده'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-end">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onTogglePin(inv.id)}
                          title="سنجاق به بالای فهرست"
                          aria-label={`سنجاق فاکتور ${inv.invoiceNumber}`}
                          className={`p-1.5 rounded-lg border cursor-pointer ${
                            pinnedIds.includes(inv.id)
                              ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300'
                              : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[15px]">push_pin</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintInvoice(inv)}
                          title="پیش‌نمایش چاپ و دانلود PDF"
                          aria-label={`چاپ و PDF فاکتور ${inv.invoiceNumber}`}
                          className="p-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">print</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendToCustomer(inv)}
                          title="ارسال به مشتری (واتساپ، تلگرام، بله، روبیکا، ایمیل، لینک)"
                          aria-label={`ارسال به مشتری ${inv.invoiceNumber}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">send</span>
                          <span>ارسال</span>
                        </button>
                        {inv.invoiceType === 'proforma' && permissions.canIssueInvoice && (
                          <button
                            type="button"
                            onClick={() => onConvertProformaToSale(inv)}
                            className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            تبدیل به فروش
                          </button>
                        )}
                        {inv.invoiceType === 'sale' && !['تسویه شده', 'پیش‌نویس', 'ابطال‌شده'].includes(inv.status) && permissions.canIssueInvoice && (
                          <button
                            type="button"
                            onClick={() => {
                              setMixedSettleTarget(inv);
                              setMixCash(String(inv.creditAmount));
                              setMixBank('0');
                              setMixBankAccountCode('');
                              setMixCheque('0');
                              setMixChequeNumber('');
                              setMixChequeBank('');
                              setMixChequeDueDate('');
                            }}
                            title="تسویه ترکیبی نقد، بانک/POS و چک (F9)"
                            className="px-2 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11px] font-semibold hover:bg-light-primary hover:text-white cursor-pointer"
                          >
                            تسویه (F9)
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <LiveTableTotalsBar
            count={filteredInvoices.length}
            selectedCount={selectedIds.length}
            currencyUnit={currencyUnit}
            metrics={[
              {
                label: 'جمع کل مبلغ',
                valueIrr: filteredInvoices.reduce((s, i) => s + i.amount, 0),
              },
              {
                label: 'جمع مانده باز',
                valueIrr: totalOpenAmount,
                tone: 'danger',
              },
            ]}
          />
        </article>

        {/* Inspector Drawer Card */}
        {inspectedInvoice && (
          <aside className="xl:col-span-4 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
              <div>
                <h2 className="font-title text-[14px] font-bold">
                  جزئیات فاکتور {inspectedInvoice.invoiceNumber}
                </h2>
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {inspectedInvoice.partyName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectedInvoice(null)}
                aria-label="بستن جزئیات فاکتور"
                className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="text-[12px] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">شناسه مودیان:</span>
                <span className="font-mono">{inspectedInvoice.moadianTaxId ?? 'ثبت‌نشده'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">شرایط پرداخت:</span>
                <span>{inspectedInvoice.paymentTerms}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">مالیات و تخفیف:</span>
                <span className="tabular-nums sensitive-money">
                  مالیات {formatMoney(inspectedInvoice.vatAmount, currencyUnit)} · تخفیف{' '}
                  {formatMoney(inspectedInvoice.discountAmount, currencyUnit)}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-[11px]">
                <strong>به حروف:</strong> {numberToPersianWords(inspectedInvoice.amount, currencyUnit)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                <div className="text-[10px] text-light-on-surface-variant">مبلغ وصول‌شده</div>
                <div className="text-[13px] font-bold tabular-nums sensitive-money">{formatMoney(inspectedInvoice.paidAmount, currencyUnit)}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                <div className="text-[10px] text-light-on-surface-variant">مانده قابل وصول</div>
                <div className="text-[13px] font-bold tabular-nums sensitive-money">{formatMoney(inspectedInvoice.creditAmount, currencyUnit)}</div>
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-light-on-surface-variant">
                <span>پیشرفت وصول</span>
                <span className="font-bold tabular-nums">{toPersianDigits(inspectedInvoice.amount > 0 ? Math.min(100, Math.max(0, Math.round((inspectedInvoice.paidAmount / inspectedInvoice.amount) * 100))) : 0)}٪</span>
              </div>
              <div className="h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${inspectedInvoice.amount > 0 ? Math.min(100, Math.max(0, (inspectedInvoice.paidAmount / inspectedInvoice.amount) * 100)) : 0}%` }} />
              </div>
              {inspectedInvoice.daysOverdue > 0 && inspectedInvoice.creditAmount > 0 && (
                <div className="flex items-center gap-1.5 text-[10.5px] text-rose-700 dark:text-rose-300">
                  <span className="material-symbols-outlined text-[14px]">warning</span>
                  {toPersianDigits(inspectedInvoice.daysOverdue)} روز تأخیر در وصول مانده فاکتور
                </div>
              )}
            </div>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2">
              <div className="text-[11px] font-bold mb-1.5">اقلام کالا ({toPersianDigits(inspectedInvoice.items.length)} ردیف):</div>
              <div className="space-y-1.5">
                {inspectedInvoice.items.map((it) => (
                  <div
                    key={it.id}
                    className="p-2 rounded-lg bg-light-surface-container-low/75 dark:bg-dark-surface-container/65 border border-light-outline-variant dark:border-dark-outline-variant text-[11px]"
                  >
                    <div className="font-semibold">{it.productName}</div>
                    <div className="flex justify-between text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 tabular-nums">
                      <span>
                        {toPersianDigits(it.quantity)} {it.unit} · {it.lotNumber ?? '-'}
                      </span>
                      <span className="font-bold text-light-on-surface dark:text-dark-on-surface sensitive-money">
                        {formatMoney(it.lineTotal, currencyUnit)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => onPrintInvoice(inspectedInvoice)}
                className="py-2 rounded-xl bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold cursor-pointer"
              >
                چاپ و دانلود PDF
              </button>
              <button
                type="button"
                onClick={() => onSendToCustomer(inspectedInvoice)}
                className="py-2 rounded-xl bg-emerald-600 text-white text-[12px] font-semibold cursor-pointer"
              >
                ارسال به مشتری
              </button>
              {inspectedInvoice.invoiceType === 'sale' && permissions.canIssueInvoice && (
                <button
                  type="button"
                  onClick={() => onCreateCorrectiveInvoice(inspectedInvoice)}
                  className="col-span-2 py-1.5 rounded-xl bg-amber-600/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11.5px] font-semibold cursor-pointer"
                >
                  صدور صورتحساب اصلاحی سامانه مودیان
                </button>
              )}
              {inspectedInvoice.invoiceType === 'sale' && !['تسویه شده', 'پیش‌نویس', 'ابطال‌شده'].includes(inspectedInvoice.status) && permissions.canIssueInvoice && (
                <button
                  type="button"
                  onClick={() => {
                    setMixedSettleTarget(inspectedInvoice);
                    setMixCash(String(inspectedInvoice.creditAmount));
                    setMixBank('0');
                    setMixBankAccountCode('');
                    setMixCheque('0');
                    setMixChequeNumber('');
                    setMixChequeBank('');
                    setMixChequeDueDate('');
                  }}
                  className="col-span-2 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
                >
                  تسویه یکجا نقدی
                </button>
              )}
            </div>
          </aside>
        )}
      </div>

      {invoiceImportOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={()=>setInvoiceImportOpen(false)}>
          <div onClick={e=>e.stopPropagation()} className="w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-3 sm:p-5 flex flex-col gap-3 text-[12px]">
            <div className="flex items-center justify-between"><h2 className="font-title text-[15px] font-bold">ورود گروهی فاکتورها از Excel / CSV</h2><button type="button" onClick={()=>setInvoiceImportOpen(false)}>بستن</button></div>
            <p className="text-light-on-surface-variant">هر شماره فاکتور یک سند با چند ردیف کالا می‌سازد. طرف‌حساب و کالا باید در اطلاعات Hesab موجود باشند؛ فاکتورهای واردشده به‌صورت پیش‌نویس ثبت می‌شوند.</p>
            <label className="rounded-xl border border-dashed border-light-outline-variant p-3 flex flex-col gap-1"><span className="font-semibold">انتخاب فایل Excel / CSV</span><input type="file" accept=".xlsx,.xls,.csv" onChange={e=>readInvoiceImportFile(e.target.files?.[0])}/>{invoiceImportFile&&<span>{invoiceImportFile} · {toPersianDigits(invoiceImportRows.length)} ردیف</span>}{invoiceImportError&&<span className="text-rose-600">{invoiceImportError}</span>}</label>
            {invoiceImportHeaders.length>0&&<>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3">{invoiceImportFields.map(field=><label key={field.key} className="flex flex-col gap-1 text-[10px]"><span>{field.label}</span><select value={invoiceImportMap[field.key]??''} onChange={e=>setInvoiceImportMap(prev=>({...prev,[field.key]:e.target.value}))} className="min-w-0 px-2 py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low"><option value="">— انتخاب نشده —</option>{invoiceImportHeaders.map(h=><option key={h} value={h}>{h}</option>)}</select></label>)}</div>
              <div className="flex flex-wrap gap-4"><span className="text-emerald-700">فاکتور قابل ثبت: {toPersianDigits(invoiceImportGroups.validInvoices.length)}</span><span className="text-rose-700">نامعتبر / ناقص: {toPersianDigits(invoiceImportGroups.invalidCount)}</span><span className="text-amber-700">شماره تکراری: {toPersianDigits(invoiceImportGroups.duplicateCount)}</span></div>
              <div className="max-h-36 overflow-auto rounded-lg border border-light-outline-variant">{invoiceImportGroups.validInvoices.slice(0,7).map(inv=><div key={inv.id} className="px-2.5 py-1.5 border-b border-light-outline-variant flex justify-between gap-2"><span>{inv.invoiceNumber} · {inv.partyName} · {toPersianDigits(inv.items.length)} ردیف</span><span>{formatMoney(inv.amount,currencyUnit)}</span></div>)}</div>
            </>}
            <div className="flex justify-end gap-2"><button type="button" onClick={()=>setInvoiceImportOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container">انصراف</button><button type="button" disabled={!invoiceImportGroups.validInvoices.length} onClick={commitInvoiceImport} className="px-4 py-1.5 rounded-lg bg-light-primary text-white disabled:opacity-40">ثبت {toPersianDigits(invoiceImportGroups.validInvoices.length)} فاکتور پیش‌نویس</button></div>
          </div>
        </div>
      )}

      {/* New Invoice Composer Modal */}
      {composerOpen && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center ${composerZenMode ? 'p-0' : 'p-4'} bg-slate-950/55 backdrop-blur-sm`}
          role="dialog"
          aria-modal="true"
          aria-label="صدور فاکتور جدید"
          onClick={() => {
            if ((newPartyName.trim() || newProductName.trim()) && !confirmDiscardComposer) {
              setConfirmDiscardComposer(true);
            } else {
              setConfirmDiscardComposer(false);
              setComposerOpen(false);
            }
          }}
        >
          <form
            onSubmit={handleCreateInvoice}
            onKeyDown={(e) => {
              if (e.altKey && e.key.toLowerCase() === 's') {
                e.preventDefault();
                submitInvoiceRecord(false);
              } else if (
                e.key === 'Enter' &&
                !(e.target instanceof HTMLTextAreaElement) &&
                !(e.target instanceof HTMLButtonElement) &&
                (e.target as HTMLElement).getAttribute('placeholder')?.includes('بارکد') !== true
              ) {
                e.preventDefault();
                const focusables = Array.from(
                  e.currentTarget.querySelectorAll<HTMLElement>('input, select, textarea, button[type="submit"]')
                ).filter((el) => !el.hasAttribute('disabled'));
                const idx = focusables.indexOf(e.target as HTMLElement);
                if (idx >= 0 && idx < focusables.length - 1) focusables[idx + 1].focus();
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${composerZenMode ? 'max-w-5xl h-[96vh] rounded-xl' : 'max-w-2xl max-h-[92vh] rounded-2xl'} bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-5 flex flex-col gap-3 overflow-y-auto`}
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
              <div>
                <h2 className="font-title text-[16px] font-bold">صدور فاکتور / پیش‌فاکتور جدید</h2>
                <span className="text-[10.5px] text-light-on-surface-variant">
                  بزرگنمایی فرم: <kbd dir="ltr" className="font-mono">Alt+Z</kbd> · ذخیره فوری: <kbd dir="ltr" className="font-mono">Alt+S</kbd>
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setComposerZenMode((v) => !v)}
                  title="حالت تمام‌صفحه فرم (Alt+Z)"
                  className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {composerZenMode ? 'fullscreen_exit' : 'fullscreen'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if ((newPartyName.trim() || newProductName.trim()) && !confirmDiscardComposer) {
                      setConfirmDiscardComposer(true);
                    } else {
                      setConfirmDiscardComposer(false);
                      setComposerOpen(false);
                    }
                  }}
                  className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>

            {confirmDiscardComposer && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2 text-[11.5px]">
                <span className="font-bold">اطلاعات فاکتور هنوز ثبت نشده است. بستن فرم؟</span>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setConfirmDiscardComposer(false)} className="px-2.5 py-1 rounded bg-light-surface-container cursor-pointer">
                    ادامه ویرایش
                  </button>
                  <button type="button" onClick={() => { setConfirmDiscardComposer(false); setComposerOpen(false); }} className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer">
                    بستن فرم
                  </button>
                </div>
              </div>
            )}

            {formError && (
              <div className="p-2.5 rounded-lg bg-light-error-container text-light-on-error-container text-[12px] font-semibold">
                {formError}
              </div>
            )}

            {/* Quick Barcode / SKU Lookup Bar + Inline Gemini Vision OCR */}
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]">
              <span className="material-symbols-outlined text-[18px] text-light-tertiary">qr_code_scanner</span>
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyBarcodeOrProduct(barcodeInput);
                  }
                }}
                placeholder="اسکن بارکد یا تایپ کد SKU کالا (مثلاً YRN-402) و Enter..."
                className="flex-1 min-w-[180px] bg-transparent outline-none"
              />
              <button
                type="button"
                onClick={() => applyBarcodeOrProduct(barcodeInput)}
                className="px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
              >
                انتخاب کالا
              </button>
              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer">
                <span className="material-symbols-outlined text-[14px]">document_scanner</span>
                <span>{ocrInlineLoading ? 'در حال OCR...' : 'اسکن تصویر فاکتور (OCR)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setOcrInlineLoading(true);
                    setOcrInlineStatus('در حال استخراج اطلاعات با Gemini Vision...');
                    const reader = new FileReader();
                    reader.onload = async () => {
                      try {
                        const resp = await fetch('/api/ai/vision-scan', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            imageBase64: reader.result,
                            mimeType: file.type || 'image/jpeg',
                            note: 'فاکتور فروش یا خرید',
                          }),
                        });
                        const data = await resp.json();
                        if (data.ok && data.extracted) {
                          if (data.extracted.partyName) setNewPartyName(data.extracted.partyName);
                          if (data.extracted.productOrDescription) setNewProductName(data.extracted.productOrDescription);
                          if (data.extracted.quantity) setNewQty(String(data.extracted.quantity));
                          if (data.extracted.unitPriceIrr) setNewUnitPrice(String(data.extracted.unitPriceIrr));
                          setOcrInlineStatus('اطلاعات فاکتور از تصویر با موفقیت پر شد.');
                        } else {
                          setOcrInlineStatus(data.error || 'خطا در تحلیل تصویر OCR');
                        }
                      } catch {
                        setOcrInlineStatus('سرویس OCR در دسترس نیست.');
                      } finally {
                        setOcrInlineLoading(false);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            </div>
            {ocrInlineStatus && (
              <div className="px-3 py-1.5 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold">
                {ocrInlineStatus}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع سند</span>
                <select
                  value={newType}
                  onChange={(e) => {
                    const nextType = e.target.value as InvoiceType;
                    setNewType(nextType);
                    if (nextType !== 'purchase') setNewPurchaseOrderId('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(INVOICE_TYPE_LABELS) as InvoiceType[]).map((k) => (
                    <option key={k} value={k}>
                      {INVOICE_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              {newType === 'purchase' && (
                <label className="flex flex-col gap-1 sm:col-span-3">
                  <span className="font-semibold">اتصال به سفارش خرید (اختیاری)</span>
                  <select
                    value={newPurchaseOrderId}
                    onChange={(e) => {
                      const order = purchaseOrders.find((candidate) => candidate.id === e.target.value);
                      setNewPurchaseOrderId(e.target.value);
                      if (!order) return;
                      const party = parties.find((candidate) => candidate.id === order.supplierPartyId);
                      const line = order.lines.find((candidate) => {
                        const alreadyInvoiced = invoices
                          .filter((entry) => entry.purchaseOrderId === order.id && entry.invoiceType === 'purchase' && entry.status !== 'ابطال‌شده' && entry.warehouse === candidate.warehouse)
                          .flatMap((entry) => entry.items.filter((item) => item.sku === candidate.sku))
                          .reduce((sum, item) => sum + item.quantity, 0);
                        return candidate.receivedQuantity > alreadyInvoiced;
                      });
                      if (party) {
                        setNewPartyName(party.name);
                        setNewPartyPhone(party.phone);
                        setNewPartyEmail(party.email);
                      }
                      if (line) {
                        const alreadyInvoiced = invoices
                          .filter((entry) => entry.purchaseOrderId === order.id && entry.invoiceType === 'purchase' && entry.status !== 'ابطال‌شده' && entry.warehouse === line.warehouse)
                          .flatMap((entry) => entry.items.filter((item) => item.sku === line.sku))
                          .reduce((sum, item) => sum + item.quantity, 0);
                        const product = inventory.find((candidate) => candidate.id === line.inventoryItemId);
                        setNewWarehouse(line.warehouse);
                        if (product) setNewProductName(product.name);
                        const unbilledQuantity = line.receivedQuantity - alreadyInvoiced;
                        const receiptLayers = (order.receipts ?? []).filter((receipt) => receipt.inventoryItemId === line.inventoryItemId);
                        if (receiptLayers.length) {
                          let skip = alreadyInvoiced;
                          const nextLayer = receiptLayers.find((receipt) => {
                            const skipped = Math.min(skip, receipt.quantity);
                            skip -= skipped;
                            return receipt.quantity - skipped > 0;
                          });
                          if (nextLayer) {
                            const skippedBeforeLayer = Math.max(0, alreadyInvoiced - receiptLayers
                              .slice(0, receiptLayers.indexOf(nextLayer))
                              .reduce((sum, receipt) => sum + receipt.quantity, 0));
                            setNewQty(String(Math.min(unbilledQuantity, nextLayer.quantity - skippedBeforeLayer)));
                            setNewUnitPrice(String(nextLayer.unitCost));
                          }
                        } else {
                          setNewQty(String(unbilledQuantity));
                          setNewUnitPrice(String(line.receivedQuantity > 0
                            ? Math.round(line.receivedValue / line.receivedQuantity)
                            : line.estimatedUnitCost));
                        }
                      } else {
                        setFormError('برای این سفارش مقدار دریافت‌شده فاکتور‌نشده وجود ندارد.');
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="">بدون اتصال به سفارش</option>
                    {purchaseOrders.filter((order) =>
                      order.status !== 'پیش‌نویس' && order.status !== 'لغوشده' &&
                      order.lines.some((line) => line.receivedQuantity > 0) &&
                      (!order.supplierPartyId || parties.some((party) => party.id === order.supplierPartyId))
                    ).map((order) => (
                      <option key={order.id} value={order.id}>
                        {order.orderNumber} — {order.supplierName} — دریافت {toPersianDigits(order.lines.reduce((sum, line) => sum + line.receivedQuantity, 0))}
                      </option>
                    ))}
                  </select>
                  <span className="text-[10px] text-light-on-surface-variant">فقط مقدار دریافت‌شده و فاکتور‌نشده قابل تطبیق است؛ بدهی از خود فاکتور خرید ایجاد می‌شود.</span>
                </label>
              )}

              {(newType === 'sale_return' || newType === 'purchase_return') && (
                <label className="flex flex-col gap-1 sm:col-span-3">
                  <span className="font-semibold">فاکتور مبدأ برگشت</span>
                  <select
                    value={newSourceInvoiceId}
                    onChange={(e) => {
                      const selectedSource = invoices.find((entry) => entry.id === e.target.value);
                      setNewSourceInvoiceId(e.target.value);
                      setNewSourceLineId('');
                      if (selectedSource) {
                        setNewWarehouse(selectedSource.warehouse);
                        setNewPartyName(selectedSource.partyName);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="">انتخاب فاکتور ثبت‌شده</option>
                    {invoices.filter((entry) => entry.invoiceType === (newType === 'sale_return' ? 'sale' : 'purchase') && entry.stockPosted).map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.invoiceNumber} — {entry.partyName}</option>
                    ))}
                  </select>
                  <span className="font-semibold mt-2">ردیف کالای فاکتور مبدأ</span>
                  <select
                    value={newSourceLineId}
                    onChange={(e) => setNewSourceLineId(e.target.value)}
                    disabled={!newSourceInvoiceId}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant disabled:opacity-50"
                  >
                    <option value="">انتخاب ردیف کالا</option>
                    {invoices.find((entry) => entry.id === newSourceInvoiceId)?.items.map((line) => (
                      <option key={line.id} value={line.id}>{line.productName} — {line.sku} — مقدار {toPersianDigits(line.quantity)}</option>
                    ))}
                  </select>
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">ردیف دقیق کالا را انتخاب کنید؛ کد کالای آن باید با کالای فاکتور برگشت یکسان باشد.</span>
                </label>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-semibold">سطح قیمت فروش</span>
                <select
                  value={newPriceTier}
                  onChange={(e) => setNewPriceTier(e.target.value as PriceTierKey)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(PRICE_TIER_LABELS) as PriceTierKey[]).map((pt) => (
                    <option key={pt} value={pt}>{PRICE_TIER_LABELS[pt]}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">ارز فاکتور</span>
                <select
                  value={newCurrency}
                  onChange={(e) => setNewCurrency(e.target.value as ForeignCurrencyCode)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(CURRENCY_META) as ForeignCurrencyCode[]).map((code) => (
                    <option key={code} value={code}>
                      {code} — {CURRENCY_META[code].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع صورتحساب مودیان</span>
                <select
                  value={newMoadianType}
                  onChange={(e) => setNewMoadianType(e.target.value as MoadianInvoiceType)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="type1">نوع اول (به‌همراه مشخصات خریدار)</option>
                  <option value="type2">نوع دوم (بدون نیاز به مشخصات خریدار)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">الگوی مودیان (۱ تا ۷)</span>
                <select
                  value={newMoadianPattern}
                  onChange={(e) => setNewMoadianPattern(e.target.value as MoadianPatternKey)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(MOADIAN_PATTERN_LABELS) as MoadianPatternKey[]).map((pk) => (
                    <option key={pk} value={pk}>{MOADIAN_PATTERN_LABELS[pk].label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">انبار تحویل</span>
                <select
                  value={newWarehouse}
                  onChange={(e) => setNewWarehouse(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="انبار مرکزی FIFO">انبار مرکزی FIFO</option>
                  <option value="انبار گمرک شهید رجایی">انبار گمرک شهید رجایی</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نام مشتری / طرف‌حساب *</span>
                <input
                  type="text"
                  list="party-suggestions"
                  required
                  value={newPartyName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewPartyName(val);
                    const matched = parties.find((p) => p.name === val);
                    if (matched) {
                      if (matched.phone) setNewPartyPhone(matched.phone);
                      if (matched.email) setNewPartyEmail(matched.email);
                      setNewPriceTier(matched.priceTier);
                      if (matched.discountPct > 0) setNewDiscountPct(String(matched.discountPct));
                    }
                  }}
                  placeholder="مثلاً: نساجی کویر یزد"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <datalist id="party-suggestions">
                  {parties.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">موبایل مشتری</span>
                <input
                  type="text"
                  dir="ltr"
                  value={newPartyPhone}
                  onChange={(e) => setNewPartyPhone(e.target.value)}
                  placeholder="09123456789"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ایمیل مشتری</span>
                <input
                  type="email"
                  dir="ltr"
                  value={newPartyEmail}
                  onChange={(e) => setNewPartyEmail(e.target.value)}
                  placeholder="ap@company.ir"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شرح کالا / خدمات *</span>
                <input
                  type="text"
                  required
                  value={newProductName}
                  onChange={(e) => setNewProductName(e.target.value)}
                  placeholder="مثلاً: نخ پلی‌استر DTY 150/48"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">مرکز هزینه</span>
                <select
                  value={newCostCenter}
                  onChange={(e) => setNewCostCenter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {costCenters.map((cc) => (
                    <option key={cc.id} value={cc.name}>{cc.code} — {cc.name}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">بازاریاب / واسطه (پورسانت)</span>
                <input
                  type="text"
                  value={newBrokerName}
                  onChange={(e) => setNewBrokerName(e.target.value)}
                  placeholder="اختیاری..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">وزن / مقدار</span>
                <input
                  type="number"
                  min={1}
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">کارتن / عدل</span>
                <input
                  type="number"
                  min={0}
                  value={newCartons}
                  onChange={(e) => setNewCartons(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">بوبین / رول</span>
                <input
                  type="number"
                  min={0}
                  value={newBobbins}
                  onChange={(e) => setNewBobbins(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">فی واحد (ریال)</span>
                <input
                  type="number"
                  min={1}
                  value={newUnitPrice}
                  onChange={(e) => setNewUnitPrice(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تخفیف (٪)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={newDiscountPct}
                  onChange={(e) => setNewDiscountPct(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ارزش افزوده (٪)</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={newVatPct}
                  onChange={(e) => setNewVatPct(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شرایط پرداخت</span>
                <input
                  type="text"
                  value={newPaymentTerms}
                  onChange={(e) => setNewPaymentTerms(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ صدور</span>
                <input
                  type="text"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ سررسید</span>
                <input
                  type="text"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>

            <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3 flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div>
                <div>جمع خالص: {formatMoney(composerTotals.grandTotal, currencyUnit)}</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  به حروف: {numberToPersianWords(composerTotals.grandTotal, currencyUnit)}
                </div>
              </div>
              {composerTotals.foreignAmount && (
                <div className="font-mono font-bold text-light-tertiary">
                  معادل ارزی: {composerTotals.foreignAmount} {newCurrency}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-4 py-2 rounded-xl bg-light-surface-container dark:bg-dark-surface-container text-[12px] font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => submitInvoiceRecord(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-[12px] font-semibold cursor-pointer"
              >
                ذخیره در صف رزرو موقت
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold cursor-pointer"
              >
                ثبت و صدور فاکتور
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mixed Settlement (F9) Modal */}
      {mixedSettleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="تسویه ترکیبی فاکتور"
          onClick={() => setMixedSettleTarget(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!mixedSettlementValid) return;
              const settled = onMixedSettleInvoice(
                mixedSettleTarget.id,
                Math.max(0, Number(mixCash) || 0),
                Math.max(0, Number(mixBank) || 0),
                Math.max(0, Number(mixCheque) || 0),
                mixedChequeAmount > 0 ? { chequeNumber: mixChequeNumber.trim(), bank: mixChequeBank.trim(), dueDate: mixChequeDueDate.trim() } : undefined,
                mixBankAccountCode || undefined
              );
              if (settled) setMixedSettleTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]"
          >
            <h2 className="font-title text-[15px] font-bold">
              تسویه ترکیبی (F9) — {mixedSettleTarget.invoiceNumber}
            </h2>
            <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container flex justify-between">
              <span>مانده قابل تسویه:</span>
              <strong className="sensitive-money">{formatMoney(mixedSettleTarget.creditAmount, currencyUnit)}</strong>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">دریافت نقدی صندوق (ریال)</span>
              <input type="number" min={0} value={mixCash} onChange={(e) => setMixCash(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کارتخوان POS / حواله پایا بانکی (ریال)</span>
              <input type="number" min={0} value={mixBank} onChange={(e) => setMixBank(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            {Number(mixBank) > 0 && (
              <label className="flex flex-col gap-1">
                <span className="font-semibold">حساب بانکی مقصد</span>
                <select value={mixBankAccountCode} onChange={(e) => setMixBankAccountCode(e.target.value)} required className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <option value="">انتخاب حساب بانکی</option>
                  {bankAccounts.map((account) => <option key={account.code} value={account.code}>{account.code} · {account.title}</option>)}
                </select>
                {!bankAccounts.length && <span className="text-rose-600">در کدینگ حساب معین بانکی تعریف نشده است.</span>}
              </label>
            )}
            <label className="flex flex-col gap-1">
              <span className="font-semibold">چک صیادی دریافتی (ریال)</span>
              <input type="number" min={0} value={mixCheque} onChange={(e) => setMixCheque(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            {mixedChequeAmount > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-light-outline-variant p-3">
                <label className="flex flex-col gap-1"><span className="font-semibold">شماره چک</span><input value={mixChequeNumber} onChange={(e) => setMixChequeNumber(e.target.value)} required className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" /></label>
                <label className="flex flex-col gap-1"><span className="font-semibold">بانک صادرکننده</span><input value={mixChequeBank} onChange={(e) => setMixChequeBank(e.target.value)} required className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" /></label>
                <label className="flex flex-col gap-1 sm:col-span-2"><span className="font-semibold">تاریخ سررسید (شمسی: ۱۴۰۵/۰۹/۲۸)</span><input value={mixChequeDueDate} onChange={(e) => setMixChequeDueDate(e.target.value)} placeholder="۱۴۰۵/۰۹/۲۸" required pattern="[0-9۰-۹٠-٩]{4}/[0-9۰-۹٠-٩]{2}/[0-9۰-۹٠-٩]{2}" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" /></label>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMixedSettleTarget(null)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">
                انصراف
              </button>
              <div className="flex flex-col items-end gap-1">
                <span className={mixedSettlementTotal > mixedSettleTarget.creditAmount ? 'text-rose-600' : 'text-light-on-surface-variant'}>جمع پرداخت: {formatMoney(mixedSettlementTotal, currencyUnit)} / مانده: {formatMoney(mixedSettleTarget.creditAmount, currencyUnit)}</span>
                {mixedSettlementTotal > mixedSettleTarget.creditAmount && <span className="text-rose-600">مبلغ پرداخت از مانده فاکتور بیشتر است.</span>}
                <button type="submit" disabled={!mixedSettlementValid} className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                  ثبت تسویه ترکیبی
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Consolidated Statement Modal */}
      {consolidatedOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="صورتحساب تجمیعی طرف‌حساب"
          onClick={() => setConsolidatedOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 max-h-[88vh] overflow-y-auto text-[12px]"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">صورتحساب تجمیعی مشتری / تامین‌کننده</h2>
              <button type="button" onClick={() => setConsolidatedOpen(false)} className="p-1 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <select
              value={consolidatedParty}
              onChange={(e) => setConsolidatedParty(e.target.value)}
              className="px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
            >
              {parties.map((p) => (
                <option key={p.id} value={p.name}>{p.name} ({p.code})</option>
              ))}
            </select>
            {(() => {
              const rows = invoices.filter((i) => i.partyName === consolidatedParty && i.status !== 'ابطال‌شده');
              const sumAmount = rows.reduce((s, r) => s + r.amount, 0);
              const sumOpen = rows.reduce((s, r) => s + r.creditAmount, 0);
              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                      <div className="text-[11px] text-light-on-surface-variant">تعداد فاکتورها</div>
                      <div className="font-bold text-[14px]">{toPersianDigits(rows.length)} فقره</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                      <div className="text-[11px] text-light-on-surface-variant">جمع کل گردش</div>
                      <div className="font-bold text-[14px] sensitive-money">{formatMoney(sumAmount, currencyUnit)}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25">
                      <div className="text-[11px] text-light-on-surface-variant">مانده بدهی باز</div>
                      <div className="font-bold text-[14px] sensitive-money">{formatMoney(sumOpen, currencyUnit)}</div>
                    </div>
                  </div>
                  <div className="divide-y divide-light-outline-variant">
                    {rows.map((r) => (
                      <div key={r.id} className="py-2 flex items-center justify-between">
                        <div>
                          <span className="font-mono font-bold me-2">{r.invoiceNumber}</span>
                          <span className="text-[11px] text-light-on-surface-variant">{r.date}</span>
                        </div>
                        <div className="font-bold tabular-nums sensitive-money">{formatMoney(r.amount, currencyUnit)}</div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Split Compare Two Invoices Modal */}
      {compareModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="مقایسه دو فاکتور کنار هم"
          onClick={() => setCompareModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">مقایسه تطبیقی ۲ فاکتور در نمای Split</h2>
              <button type="button" onClick={() => setCompareModalOpen(false)} className="p-1 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { id: compareLeftId, setId: setCompareLeftId, title: 'فاکتور اول' },
                { id: compareRightId, setId: setCompareRightId, title: 'فاکتور دوم' },
              ].map((col, idx) => {
                const inv = invoices.find((i) => i.id === col.id) ?? invoices[0];
                return (
                  <div key={idx} className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-2">
                    <select
                      value={col.id}
                      onChange={(e) => col.setId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-bold"
                    >
                      {invoices.map((i) => (
                        <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.partyName}</option>
                      ))}
                    </select>
                    {inv && (
                      <div className="space-y-1 text-[11.5px]">
                        <div>طرف‌حساب: <strong>{inv.partyName}</strong></div>
                        <div>تاریخ: {inv.date} · سررسید: {inv.dueDate}</div>
                        <div>مبلغ کل: <strong className="sensitive-money">{formatMoney(inv.amount, currencyUnit)}</strong></div>
                        <div>مانده باز: <strong className="sensitive-money">{formatMoney(inv.creditAmount, currencyUnit)}</strong></div>
                        <div>وضعیت: <span className="font-bold">{inv.status}</span></div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
