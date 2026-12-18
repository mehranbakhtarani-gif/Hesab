import * as XLSX from 'xlsx';
import React, { useMemo, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  CURRENCY_META,
  toPersianDigits,
} from '../data/accountingData';
import { parseBankSmsText, parseBatchChequesText } from '../data/enterpriseEngines';
import { ChequeSmartPreset, filterChequesAdvanced } from '../data/parityEngines';
import { LiveTableTotalsBar } from './ParityOverlays';
import {
  CalibratedChequePrintModal,
  ChequeCashflowCalendar,
  ChequeMaturityTimeline,
} from './TreasuryParityPanels';
import {
  BankTransaction,
  ChequeItem,
  CurrencyRate,
  CurrencyUnit,
  FixedAsset,
  ForeignCurrencyCode,
  RbacPermissions,
} from '../types';

interface AssetsWorkspaceProps {
  initialSubTab?: 'cheques' | 'currencies' | 'assets';
  cheques: ChequeItem[];
  bankTxs: BankTransaction[];
  assets: FixedAsset[];
  currencies: CurrencyRate[];
  currencyUnit: CurrencyUnit;
  permissions: RbacPermissions;
  onUpdateChequeStatus: (id: string, status: ChequeItem['status']) => void;
  onAddCheque: (cheque: ChequeItem) => void;
  onBatchAddCheques: (cheques: ChequeItem[]) => void;
  onAddBankTx: (tx: BankTransaction) => void;
  onFundTransfer: (fromAcc: string, toAcc: string, amountIrr: number, note: string) => void;
  onRunMonthlyDepreciation: () => void;
  onUpdateCurrencyRate: (code: ForeignCurrencyCode, newRate: number) => void;
  onOpenReconcile: () => void;
}

export const AssetsWorkspace: React.FC<AssetsWorkspaceProps> = ({
  initialSubTab = 'cheques',
  cheques,
  bankTxs,
  assets,
  currencies,
  currencyUnit,
  permissions,
  onUpdateChequeStatus,
  onAddCheque,
  onBatchAddCheques,
  onAddBankTx,
  onFundTransfer,
  onRunMonthlyDepreciation,
  onUpdateCurrencyRate,
  onOpenReconcile,
}) => {
  const [subTab, setSubTab] = useState<'cheques' | 'currencies' | 'assets'>(initialSubTab);
  const [chequeSearch, setChequeSearch] = useState('');
  const [chequeTypeFilter, setChequeTypeFilter] = useState<'همه' | 'دریافتنی' | 'پرداختنی'>('همه');
  const [chequeStatusFilter, setChequeStatusFilter] = useState<'همه' | ChequeItem['status']>('همه');
  const [chequePreset, setChequePreset] = useState<ChequeSmartPreset>('all');
  const [chequeMinAmount, setChequeMinAmount] = useState('');
  const [chequeViewMode, setChequeViewMode] = useState<'table' | 'calendar' | 'timeline'>('table');
  const [calibratedCheque, setCalibratedCheque] = useState<ChequeItem | null>(null);
  const [assetCategoryFilter, setAssetCategoryFilter] = useState('همه');

  // Treasury Modals
  const [addChequeOpen, setAddChequeOpen] = useState(false);
  const [chkNum, setChkNum] = useState('');
  const [chkSayadi, setChkSayadi] = useState('');
  const [chkParty, setChkParty] = useState('');
  const [chkBank, setChkBank] = useState('بانک ملت');
  const [chkSettlementAccount, setChkSettlementAccount] = useState('بانک ملت — جاری ۲۴۸۹');
  const [chkBranch, setChkBranch] = useState('شعبه بازار');
  const [chkIssueDate, setChkIssueDate] = useState(() => getTodayShamsi());
  const [chkDueDate, setChkDueDate] = useState('۱۴۰۴/۱۰/۲۰');
  const [chkReason, setChkReason] = useState('تسویه فاکتور فروش');
  const [chkAmount, setChkAmount] = useState('45000000');
  const [chkType, setChkType] = useState<'دریافتنی' | 'پرداختنی'>('دریافتنی');

  const [batchChequeOpen, setBatchChequeOpen] = useState(false);
  const [batchStatusOpen, setBatchStatusOpen] = useState(false);
  const [batchTargetStatus, setBatchTargetStatus] = useState<ChequeItem['status']>('پاس شده');
  const [batchText, setBatchText] = useState(
    'CHK-99101,1404882910044112,شرکت نگین بافت,بانک تجارت,1404/10/20,75000000,دریافتنی'
  );

  const [smsOpen, setSmsOpen] = useState(false);
  const [smsInput, setSmsInput] = useState(
    'بانک ملت: واریز مبلغ ۴۵,۰۰۰,۰۰۰ ریال به حساب ۲۴۸۹ شماره پیگیری 8842109 مورخ ۱۴۰۴/۰۹/۲۸'
  );

  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftCountedCash, setShiftCountedCash] = useState('22500000');

  const [transferOpen, setTransferOpen] = useState(false);
  const [txFrom, setTxFrom] = useState('صندوق مرکزی (۱۰۱۰۱)');
  const [txTo, setTxTo] = useState('بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)');
  const [txAmt, setTxAmt] = useState('15000000');
  const [txNote, setTxNote] = useState('انتقال وجه پایان روز');

  // FX Quick Converter State
  const [fxAmount, setFxAmount] = useState('1000');
  const [fxCode, setFxCode] = useState<ForeignCurrencyCode>('USD');

  const filteredCheques = useMemo(() => {
    const base = filterChequesAdvanced(cheques, {
      search: chequeSearch,
      typeFilter: chequeTypeFilter === 'همه' ? 'all' : chequeTypeFilter,
      preset: chequePreset,
      minAmountIrr: Number(chequeMinAmount) || 0,
    });
    return base.filter((c) => chequeStatusFilter === 'همه' || c.status === chequeStatusFilter);
  }, [cheques, chequeTypeFilter, chequeStatusFilter, chequeSearch, chequePreset, chequeMinAmount]);

  const filteredAssets = useMemo(
    () => assets.filter((a) => assetCategoryFilter === 'همه' || a.category === assetCategoryFilter),
    [assets, assetCategoryFilter]
  );

  const batchChequeAnalysis = useMemo(() => {
    const parsed = parseBatchChequesText(batchText);
    const seen = new Set<string>();
    const existing = new Set(cheques.flatMap((ch) => [ch.chequeNumber.trim(), (ch.sayadiId ?? '').trim()].filter(Boolean)));
    const ready: Omit<ChequeItem, 'id'>[] = [];
    let duplicateCount = 0;
    let invalidDateCount = 0;
    for (const cheque of parsed) {
      const key = cheque.sayadiId?.trim() || cheque.chequeNumber.trim();
      if (existing.has(cheque.chequeNumber.trim()) || (cheque.sayadiId && existing.has(cheque.sayadiId.trim())) || seen.has(key)) {
        duplicateCount += 1;
        continue;
      }
      if (!/^\d{4}\/\d{2}\/\d{2}$/.test(cheque.dueDate)) {
        invalidDateCount += 1;
        continue;
      }
      seen.add(key);
      ready.push(cheque);
    }
    return {
      ready,
      parsedCount: parsed.length,
      duplicateCount,
      invalidDateCount,
      totalAmount: ready.reduce((sum, cheque) => sum + cheque.amount, 0),
    };
  }, [batchText, cheques]);

  const [excelOpen,setExcelOpen]=useState(false);
  const [excelRows,setExcelRows]=useState<Record<string,unknown>[]>([]);
  const [excelHeaders,setExcelHeaders]=useState<string[]>([]);
  const [excelMap,setExcelMap]=useState<Record<string,string>>({});
  const [excelError,setExcelError]=useState('');
  const fields=[
    {key:'number',label:'شماره چک',aliases:['شماره چک','سریال','cheque number']},
    {key:'sayad',label:'شناسه صیاد',aliases:['شناسه صیاد','sayadi id']},
    {key:'party',label:'طرف‌حساب',aliases:['طرف حساب','طرف‌حساب','party']},
    {key:'bank',label:'بانک',aliases:['بانک','bank']},
    {key:'issueDate',label:'تاریخ صدور',aliases:['تاریخ صدور','issue date','issuedate']},
    {key:'date',label:'سررسید',aliases:['سررسید','تاریخ سررسید','due date']},
    {key:'amount',label:'مبلغ ریال',aliases:['مبلغ','مبلغ ریال','amount']},
    {key:'type',label:'نوع',aliases:['نوع','type']},
    {key:'account',label:'حساب وصول / پرداخت',aliases:['حساب وصول','حساب پرداخت','settlement account']},
    {key:'branch',label:'شعبه',aliases:['شعبه','نام شعبه','branch']},
    {key:'reason',label:'بابت',aliases:['بابت','شرح','reason','description']}
  ];
  const norm=(s:string)=>s.toLowerCase().replace(/[ي]/g,'ی').replace(/[ك]/g,'ک').replace(/[\s_\u200c-]/g,'');
  const digits=(s:string)=>s.replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632));
  const normalizeDate=(value:string)=>{
    const date=digits(value.trim()).replace(/[.-]/g,'/');
    const match=date.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if(!match)return null;
    const year=Number(match[1]),month=Number(match[2]),day=Number(match[3]);
    if(year<1300||year>1500||month<1||month>12||day<1)return null;
    const residue=((year%33)+33)%33;
    const leap=[1,5,9,13,17,22,26,30].includes(residue);
    const maxDay=month<=6?31:month<=11?30:leap?30:29;
    if(day>maxDay)return null;
    return `${year}/${String(month).padStart(2,'0')}/${String(day).padStart(2,'0')}`;
  };
  const readExcel=async(file?:File)=>{
    if(!file)return;
    setExcelError('');setExcelRows([]);setExcelHeaders([]);setExcelMap({});
    try{
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
      const sheet=wb.Sheets[wb.SheetNames[0]];
      if(!sheet)throw Error('برگه یافت نشد.');
      const rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:'',raw:false});
      if(!rows.length)throw Error('فایل خالی است.');
      const headers=Object.keys(rows[0]),map:Record<string,string>={};
      fields.forEach(f=>{const h=headers.find(h=>f.aliases.some(a=>norm(a)===norm(h)));if(h)map[f.key]=h;});
      setExcelRows(rows);setExcelHeaders(headers);setExcelMap(map);
    }catch(e){setExcelError(e instanceof Error?e.message:'خطا در خواندن فایل');}
  };
  const excelAnalysis=useMemo(()=>{
    const identifiers=new Set(cheques.flatMap(c=>[digits(c.chequeNumber.trim()),digits((c.sayadiId??'').trim())]).filter(Boolean));
    const ready:ChequeItem[]=[];let duplicateCount=0,invalidCount=0;
    excelRows.forEach((row,i)=>{
      const cell=(k:string)=>digits(String(row[excelMap[k]??'']??'').trim());
      const number=cell('number'),sayad=cell('sayad'),party=String(row[excelMap.party??'']??'').trim(),bank=String(row[excelMap.bank??'']??'').trim();
      const date=normalizeDate(cell('date'));
      const issueDateRaw=cell('issueDate');
      const issueDate=issueDateRaw?normalizeDate(issueDateRaw):undefined;
      const amount=Number(cell('amount').replace(/[,،٬\s]/g,''));
      const rawType=cell('type').replace(/[ي]/g,'ی').replace(/[ك]/g,'ک').trim().toLowerCase();
      const type=rawType==='دریافتنی'||rawType==='receivable'?'دریافتنی':rawType==='پرداختنی'||rawType==='payable'?'پرداختنی':null;
      const duplicate=Boolean(number&&(identifiers.has(number)||(sayad&&identifiers.has(sayad))||(sayad&&sayad===number)));
      if(duplicate){duplicateCount++;return;}
      const invalid= !number||!party||!bank||!type||!date||(issueDateRaw&&!issueDate)||!Number.isSafeInteger(amount)||amount<=0||Boolean(sayad&&!/^\d{16}$/.test(sayad));
      if(invalid){invalidCount++;return;}
      identifiers.add(number);if(sayad)identifiers.add(sayad);
      ready.push({id:`excel-chk-${i}`,chequeNumber:number,sayadiId:sayad||undefined,party,bank,dueDate:date,issueDate:issueDate ?? undefined,amount,type,status:'در جریان',settlementAccount:String(row[excelMap.account??'']??'').trim()||undefined,branchName:String(row[excelMap.branch??'']??'').trim()||undefined,reason:String(row[excelMap.reason??'']??'').trim()||undefined});
    });
    return {ready,duplicateCount,invalidCount,totalAmount:ready.reduce((sum,ch)=>sum+ch.amount,0)};
  },[excelRows,excelMap,cheques]);

  const selectedFxRate = currencies.find((c) => c.code === fxCode)?.rateToIrr ?? 685_000;
  const convertedIrr = (Number(fxAmount) || 0) * selectedFxRate;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Header & Sub-Tabs */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-title text-[16px] font-bold">
            خزانه‌داری، چک‌های صیادی، ارز و دفتر اموال ثابت
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            مدیریت چک‌های دریافتنی و پرداختنی، نرخ لحظه‌ای ارز و محاسبه استهلاک دارایی‌ها
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('cheques')}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
              subTab === 'cheques'
                ? 'bg-light-primary text-white'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            چک‌ها و بانک ({toPersianDigits(cheques.length)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('currencies')}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
              subTab === 'currencies'
                ? 'bg-light-primary text-white'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            ارزها و تسعیر ({toPersianDigits(currencies.length)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('assets')}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
              subTab === 'assets'
                ? 'bg-light-primary text-white'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            دارایی‌های ثابت ({toPersianDigits(assets.length)})
          </button>
          <button
            type="button"
            onClick={onOpenReconcile}
            className="px-3 py-1.5 rounded-full bg-light-tertiary text-white text-[12px] font-semibold cursor-pointer"
          >
            تطبیق بانکی
          </button>
        </div>
      </article>

      {subTab === 'cheques' && (
        <>
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
            {/* Treasury Tools Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!permissions.canManageTreasury}
                  onClick={() => setAddChequeOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[11.5px] font-semibold disabled:opacity-50 cursor-pointer"
                >
                  + ثبت چک صیادی
                </button>
                <button type="button" disabled={!permissions.canManageTreasury} onClick={()=>setExcelOpen(true)} className="px-3 py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-low text-[12px] disabled:opacity-50">ورود گروهی چک از Excel</button>
                <button
                  type="button"
                  disabled={!permissions.canManageTreasury || filteredCheques.length === 0}
                  onClick={() => setBatchStatusOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[11.5px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  عملیات گروهی وضعیت چک‌ها
                </button>
                <button
                  type="button"
                  disabled={!permissions.canManageTreasury}
                  onClick={() => setBatchChequeOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-medium cursor-pointer"
                >
                  ورود دسته‌ای چک (Wizard)
                </button>
                <button
                  type="button"
                  onClick={() => setSmsOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[11.5px] font-semibold cursor-pointer"
                >
                  تجزیه پیامک بانکی (SMS)
                </button>
                <button
                  type="button"
                  onClick={() => setTransferOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-medium cursor-pointer"
                >
                  انتقال وجه بین حساب‌ها
                </button>
                <button
                  type="button"
                  onClick={() => setShiftOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11.5px] font-semibold cursor-pointer"
                >
                  بستن شیفت صندوق
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
              <div className="md:col-span-4">
                <input
                  type="text"
                  value={chequeSearch}
                  onChange={(e) => setChequeSearch(e.target.value)}
                  placeholder="جستجوی شماره صیاد، طرف‌حساب یا نام بانک..."
                  className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
                />
              </div>
              <div className="md:col-span-2">
                <select
                  aria-label="نوع چک"
                  value={chequeTypeFilter}
                  onChange={(e) => setChequeTypeFilter(e.target.value as 'همه' | 'دریافتنی' | 'پرداختنی')}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
                >
                  <option value="همه">همه چک‌ها</option>
                  <option value="دریافتنی">اسناد دریافتنی</option>
                  <option value="پرداختنی">اسناد پرداختنی</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <select
                  aria-label="وضعیت چک"
                  value={chequeStatusFilter}
                  onChange={(e) => setChequeStatusFilter(e.target.value as 'همه' | ChequeItem['status'])}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
                >
                  <option value="همه">همه وضعیت‌ها</option>
                  <option value="سررسید نزدیک">سررسید نزدیک</option>
                  <option value="در جریان">در جریان</option>
                  <option value="پاس شده">پاس شده</option>
                  <option value="خرج شده">خرج شده</option>
                  <option value="برگشتی">برگشتی</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <input
                  type="number"
                  min={0}
                  value={chequeMinAmount}
                  onChange={(e) => setChequeMinAmount(e.target.value)}
                  placeholder="حداقل مبلغ (ریال)..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11.5px]"
                />
              </div>
              <div className="md:col-span-1">
                {(chequeSearch || chequeTypeFilter !== 'همه' || chequeStatusFilter !== 'همه' || chequePreset !== 'all' || chequeMinAmount) && (
                  <button
                    type="button"
                    onClick={() => {
                      setChequeSearch('');
                      setChequeTypeFilter('همه');
                      setChequeStatusFilter('همه');
                      setChequePreset('all');
                      setChequeMinAmount('');
                    }}
                    className="w-full py-1.5 rounded-lg bg-light-error-container text-light-on-error-container text-[11px] font-semibold cursor-pointer"
                  >
                    ریست
                  </button>
                )}
              </div>
            </div>

            {/* Smart Filter Presets & Calendar/Timeline Sub-View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'همه چک‌ها' },
                    { id: 'needs_action', label: 'نیازمند اقدام / برگشتی' },
                    { id: 'pending', label: 'در جریان / سررسید نزدیک' },
                    { id: 'high_value', label: 'چک‌های کلان (۵۰M+)' },
                  ] as { id: ChequeSmartPreset; label: string }[]
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setChequePreset(p.id)}
                    className={`px-2.5 py-1 rounded-full border font-semibold cursor-pointer ${
                      chequePreset === p.id
                        ? 'bg-light-primary text-white border-light-primary'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                {(
                  [
                    { id: 'table', label: 'جدول', icon: 'table_rows' },
                    { id: 'calendar', label: 'تقویم سررسید', icon: 'calendar_month' },
                    { id: 'timeline', label: 'تایم‌لاین نقدینگی', icon: 'timeline' },
                  ] as const
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setChequeViewMode(v.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      chequeViewMode === v.id
                        ? 'bg-light-primary text-white'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">{v.icon}</span>
                    <span>{v.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {chequeViewMode === 'calendar' ? (
              <ChequeCashflowCalendar
                cheques={filteredCheques}
                currencyUnit={currencyUnit}
                onCalibratePrint={setCalibratedCheque}
              />
            ) : chequeViewMode === 'timeline' ? (
              <ChequeMaturityTimeline
                cheques={filteredCheques}
                currencyUnit={currencyUnit}
                onUpdateStatus={onUpdateChequeStatus}
                canManageTreasury={permissions.canManageTreasury}
              />
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">شماره / صیاد</th>
                    <th className="py-2 px-2">طرف‌حساب</th>
                    <th className="py-2 px-2">بانک / شعبه</th>
                    <th className="py-2 px-2">نوع</th>
                    <th className="py-2 px-2">سررسید</th>
                    <th className="py-2 px-2 text-end">مبلغ</th>
                    <th className="py-2 px-2 text-center">وضعیت</th>
                    <th className="py-2 px-2 text-end">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {filteredCheques.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 px-2 font-mono">
                        <div>{c.chequeNumber}</div>
                        {c.sayadiId && <div className="text-[10px] text-light-on-surface-variant">{c.sayadiId}</div>}
                      </td>
                      <td className="py-2.5 px-2 font-semibold">{c.party}</td>
                      <td className="py-2.5 px-2">
                        <div>{c.bank}</div>
                        {c.branchName && <div className="text-[10px] text-light-on-surface-variant">{c.branchName}</div>}
                        {c.settlementAccount && <div className="text-[10px] text-light-tertiary">حساب وصول / پرداخت: {c.settlementAccount}</div>}
                      </td>
                      <td className="py-2.5 px-2">{c.type}</td>
                      <td className="py-2.5 px-2 tabular-nums">{c.dueDate}</td>
                      <td className="py-2.5 px-2 text-end font-bold tabular-nums sensitive-money">
                        {formatMoney(c.amount, currencyUnit)}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            c.status === 'پاس شده'
                              ? 'bg-success-container text-on-success-container'
                              : c.status === 'سررسید نزدیک' || c.status === 'برگشتی'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-end">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setCalibratedCheque(c)}
                            title="چاپ کالیبره برگه چک صیادی"
                            className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[10.5px] font-semibold cursor-pointer"
                          >
                            چاپ صیادی
                          </button>
                          {permissions.canManageTreasury && (
                            <>
                              {c.status !== 'پاس شده' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateChequeStatus(c.id, 'پاس شده')}
                                  className="px-2 py-1 rounded bg-success text-white text-[10.5px] font-semibold cursor-pointer"
                                >
                                  پاس
                                </button>
                              )}
                              {c.status !== 'خرج شده' && c.type === 'دریافتنی' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateChequeStatus(c.id, 'خرج شده')}
                                  className="px-2 py-1 rounded bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-semibold cursor-pointer"
                                >
                                  خرج‌کرد
                                </button>
                              )}
                              {c.status !== 'برگشتی' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateChequeStatus(c.id, 'برگشتی')}
                                  className="px-2 py-1 rounded bg-rose-600/15 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                                >
                                  برگشت
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}

            <LiveTableTotalsBar
              count={filteredCheques.length}
              currencyUnit={currencyUnit}
              metrics={[
                {
                  label: 'چک‌های دریافتنی',
                  valueIrr: filteredCheques.filter((c) => c.type === 'دریافتنی').reduce((s, c) => s + c.amount, 0),
                  tone: 'success',
                },
                {
                  label: 'چک‌های پرداختنی',
                  valueIrr: filteredCheques.filter((c) => c.type === 'پرداختنی').reduce((s, c) => s + c.amount, 0),
                  tone: 'danger',
                },
              ]}
            />
          </article>

          <CalibratedChequePrintModal
            cheque={calibratedCheque}
            currencyUnit={currencyUnit}
            onClose={() => setCalibratedCheque(null)}
          />

          {/* Bank Feed & SMS Transactions Strip */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-title text-[14px] font-bold">تراکنش‌های اخیر بانکی و پیامک‌های ثبت‌شده ({toPersianDigits(bankTxs.length)})</h2>
              <button type="button" onClick={onOpenReconcile} className="text-[11.5px] text-light-tertiary font-semibold hover:underline cursor-pointer">
                باز کردن میز مغایرت‌گیری
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-[11.5px]">
              {bankTxs.slice(0, 6).map((tx) => (
                <div key={tx.id} className="p-2.5 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border border-light-outline-variant flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{tx.bankName} · {tx.date}</div>
                    <div className="text-[11px] text-light-on-surface-variant truncate max-w-[200px]">{tx.description}</div>
                  </div>
                  <div className={`font-bold tabular-nums sensitive-money ${tx.type === 'واریز' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {tx.type === 'واریز' ? '+' : '-'}{formatMoney(tx.amount, currencyUnit, false)}
                  </div>
                </div>
              ))}
            </div>
          </article>
        </>
      )}

      {subTab === 'currencies' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
          <article className="xl:col-span-8 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento overflow-x-auto">
            <h2 className="font-title text-[14px] font-bold mb-3">نرخ ارزهای مبادلاتی و تسعیر پایان دوره</h2>
            <table className="w-full text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">ارز</th>
                  <th className="py-2 px-2">عنوان</th>
                  <th className="py-2 px-2 text-end">نرخ معادل (ریال)</th>
                  <th className="py-2 px-2 text-center">تغییر روزانه</th>
                  <th className="py-2 px-2">به‌روزرسانی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {currencies.map((cur) => (
                  <tr key={cur.code}>
                    <td className="py-2.5 px-2 font-mono font-bold">
                      {cur.code} ({CURRENCY_META[cur.code].symbol})
                    </td>
                    <td className="py-2.5 px-2">{cur.title}</td>
                    <td className="py-2.5 px-2 text-end">
                      <input
                        type="number"
                        disabled={!permissions.canManageCurrencies}
                        value={cur.rateToIrr}
                        onChange={(e) => onUpdateCurrencyRate(cur.code, Number(e.target.value) || 0)}
                        className="w-32 px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[12px] text-end"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      <span className={cur.changePct >= 0 ? 'text-success' : 'text-light-primary'}>
                        {cur.changePct >= 0 ? '+' : ''}
                        {toPersianDigits(cur.changePct)}٪
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-[11px] text-light-on-surface-variant">{cur.updatedAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>

          <article className="xl:col-span-4 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
            <h2 className="font-title text-[14px] font-bold">مبدل فوری ارز به ریال / تومان</h2>
            <label className="flex flex-col gap-1 text-[12px]">
              <span className="font-semibold">انتخاب ارز</span>
              <select
                value={fxCode}
                onChange={(e) => setFxCode(e.target.value as ForeignCurrencyCode)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px]">
              <span className="font-semibold">مبلغ ارزی</span>
              <input
                type="number"
                dir="ltr"
                value={fxAmount}
                onChange={(e) => setFxAmount(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
            </label>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[12px] space-y-1">
              <div className="text-light-on-surface-variant">معادل ریالی:</div>
              <div className="font-bold text-[15px] text-light-primary dark:text-dark-primary sensitive-money">
                {formatMoney(convertedIrr, 'IRR')}
              </div>
              <div className="text-[11px] text-light-on-surface-variant sensitive-money">
                معادل تومانی: {formatMoney(convertedIrr, 'IRT')}
              </div>
            </div>
          </article>
        </div>
      )}

      {subTab === 'assets' && (
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-bold">گروه دارایی:</span>
              {['همه', 'ماشین‌آلات انبار', 'ساختمان و سوله', 'تجهیزات IT', 'ناوگان حمل‌ونقل'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAssetCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    assetCategoryFilter === cat
                      ? 'bg-light-primary text-white'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!permissions.canCreateVoucher}
              onClick={onRunMonthlyDepreciation}
              className="px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
            >
              اجرای استهلاک ماه جاری
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">کد اموال</th>
                  <th className="py-2 px-2">عنوان دارایی</th>
                  <th className="py-2 px-2">روش استهلاک</th>
                  <th className="py-2 px-2 text-end">بهای تمام‌شده</th>
                  <th className="py-2 px-2 text-end">استهلاک انباشته</th>
                  <th className="py-2 px-2 text-end">ارزش دفتری خالص</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredAssets.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 px-2 font-mono">{a.code}</td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold">{a.name}</div>
                      <div className="text-[11px] text-light-on-surface-variant">{a.category}</div>
                    </td>
                    <td className="py-2.5 px-2">{a.method} ({toPersianDigits(a.usefulLifeYears)} سال)</td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(a.cost, currencyUnit)}
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(a.accumulatedDepreciation, currencyUnit)}
                    </td>
                    <td className="py-2.5 px-2 text-end font-bold tabular-nums sensitive-money">
                      {formatMoney(Math.max(0, a.cost - a.accumulatedDepreciation), currencyUnit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}
      {/* Add Sayadi Cheque Modal */}
      {addChequeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setAddChequeOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chkNum.trim() || !chkParty.trim()) return;
              onAddCheque({
                id: `chk-${Date.now()}`,
                chequeNumber: chkNum.trim(),
                sayadiId: chkSayadi.trim() || undefined,
                party: chkParty.trim(),
                bank: chkBank.trim(),
                settlementAccount: chkSettlementAccount.trim() || undefined,
                branchName: chkBranch.trim(),
                issueDate: chkIssueDate.trim(),
                dueDate: chkDueDate.trim(),
                reason: chkReason.trim(),
                amount: Math.max(1000, Number(chkAmount) || 0),
                type: chkType,
                status: 'در جریان',
              });
              setChkNum('');
              setChkParty('');
              setAddChequeOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-3 sm:p-5 flex flex-col gap-3 text-[12px]"
          >
            <h2 className="font-title text-[15px] font-bold">ثبت چک صیادی جدید</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" required value={chkNum} onChange={(e) => setChkNum(e.target.value)} placeholder="سریال چک (مثلاً CHK-4491)" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" value={chkSayadi} onChange={(e) => setChkSayadi(e.target.value)} placeholder="شناسه ۱۶ رقمی صیاد" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" required value={chkParty} onChange={(e) => setChkParty(e.target.value)} placeholder="نام صادرکننده / ذینفع" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <select value={chkType} onChange={(e) => setChkType(e.target.value as 'دریافتنی' | 'پرداختنی')} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <option value="دریافتنی">چک دریافتنی (مشتری)</option>
                <option value="پرداختنی">چک پرداختنی (تامین‌کننده)</option>
              </select>
              <input type="text" value={chkBank} onChange={(e) => setChkBank(e.target.value)} placeholder="نام بانک" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkBranch} onChange={(e) => setChkBranch(e.target.value)} placeholder="نام شعبه" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkSettlementAccount} onChange={(e) => setChkSettlementAccount(e.target.value)} placeholder="حساب بانکی محل وصول / پرداخت" className="col-span-2 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkIssueDate} onChange={(e) => setChkIssueDate(e.target.value)} placeholder="تاریخ صدور" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" value={chkDueDate} onChange={(e) => setChkDueDate(e.target.value)} placeholder="تاریخ سررسید" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="number" min={1000} value={chkAmount} onChange={(e) => setChkAmount(e.target.value)} placeholder="مبلغ چک (ریال)" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" value={chkReason} onChange={(e) => setChkReason(e.target.value)} placeholder="بابت (توضیحات)" className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddChequeOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">ثبت چک صیادی</button>
            </div>
          </form>
        </div>
      )}

      {excelOpen && <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true">
        <div className="w-full max-w-3xl max-h-[88vh] overflow-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]">
          <h2 className="font-title text-[15px] font-bold">ورود گروهی چک‌های صیادی</h2>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={e=>readExcel(e.target.files?.[0])}/>
          {excelError&&<p className="text-rose-600">{excelError}</p>}
          {excelHeaders.length>0&&<>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">{fields.map(f=><label key={f.key} className="flex flex-col gap-1">{f.label}<select className="rounded-lg border border-light-outline-variant p-2 bg-light-surface-container-lowest dark:bg-dark-surface-container" value={excelMap[f.key]??''} onChange={e=>setExcelMap(m=>({...m,[f.key]:e.target.value}))}><option value="">انتخاب نشده</option>{excelHeaders.map(h=><option key={h}>{h}</option>)}</select></label>)}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container p-2">قابل ثبت: <b>{toPersianDigits(excelAnalysis.ready.length)}</b></div>
              <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container p-2">تکراری: <b>{toPersianDigits(excelAnalysis.duplicateCount)}</b></div>
              <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container p-2">نامعتبر: <b>{toPersianDigits(excelAnalysis.invalidCount)}</b></div>
              <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container p-2">جمع مبلغ: <b>{formatMoney(excelAnalysis.totalAmount,currencyUnit)}</b></div>
            </div>
            <p className="text-[10px] text-light-on-surface-variant">شناسه صیاد در صورت ورود باید ۱۶ رقم باشد؛ تاریخ‌های شمسی خارج از محدوده معتبر، ردیف‌های ناقص و مبالغ نامعتبر ثبت نمی‌شوند.</p>
            {excelAnalysis.ready.slice(0,6).map(ch=><div key={ch.id}>{ch.chequeNumber} · {ch.party} · {formatMoney(ch.amount,currencyUnit)}</div>)}
          </>}
          <div className="flex justify-end gap-2"><button onClick={()=>setExcelOpen(false)}>انصراف</button><button disabled={!permissions.canManageTreasury||!excelAnalysis.ready.length} className="rounded-lg bg-light-primary text-white px-3 py-2 disabled:opacity-40" onClick={()=>{if(!permissions.canManageTreasury)return;onBatchAddCheques(excelAnalysis.ready.map((ch,i)=>({...ch,id:`excel-chk-${Date.now()}-${i}`})));setExcelOpen(false);setExcelRows([]);setExcelHeaders([]);setExcelMap({});}}>ثبت چک‌ها</button></div>
        </div>
      </div>}
      {/* Batch Cheque Wizard Modal */}
      {batchChequeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setBatchChequeOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">ورود دسته‌ای چک‌های صیادی (Batch Cheque Wizard)</h2>
            <p className="text-[11px] text-light-on-surface-variant">هر سطر: سریال، شناسه صیاد، طرف‌حساب، بانک، سررسید، مبلغ ریال، نوع (دریافتنی/پرداختنی). جداکننده ستون‌ها می‌تواند ویرگول، تب یا | باشد.</p>
            <textarea rows={6} dir="ltr" value={batchText} onChange={(e) => setBatchText(e.target.value)} className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-xl p-2.5 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">قابل ثبت</div><div className="text-base font-bold tabular-nums">{toPersianDigits(batchChequeAnalysis.ready.length)}</div></div>
              <div className="rounded-xl p-2.5 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">تکراری</div><div className="text-base font-bold tabular-nums">{toPersianDigits(batchChequeAnalysis.duplicateCount)}</div></div>
              <div className="rounded-xl p-2.5 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">تاریخ نامعتبر</div><div className="text-base font-bold tabular-nums">{toPersianDigits(batchChequeAnalysis.invalidDateCount)}</div></div>
              <div className="rounded-xl p-2.5 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">جمع مبلغ قابل ثبت</div><div className="text-sm font-bold tabular-nums sensitive-money">{formatMoney(batchChequeAnalysis.totalAmount, currencyUnit)}</div></div>
            </div>
            <div className="max-h-40 overflow-y-auto rounded-xl border border-light-outline-variant">
              {batchChequeAnalysis.ready.length === 0 ? (
                <div className="p-4 text-center text-light-on-surface-variant">سطر معتبر و غیرتکراری برای ثبت پیدا نشد.</div>
              ) : (
                <table className="w-full text-right text-[11px]">
                  <thead className="sticky top-0 bg-light-surface-container-low dark:bg-dark-surface-container"><tr><th className="p-2">سریال</th><th className="p-2">طرف‌حساب</th><th className="p-2">سررسید</th><th className="p-2">مبلغ</th></tr></thead>
                  <tbody>{batchChequeAnalysis.ready.map((ch, idx) => <tr key={`${ch.chequeNumber}-${idx}`} className="border-t border-light-outline-variant"><td className="p-2 font-mono">{ch.chequeNumber}</td><td className="p-2">{ch.party}</td><td className="p-2 font-mono">{toPersianDigits(ch.dueDate)}</td><td className="p-2 font-bold sensitive-money">{formatMoney(ch.amount, currencyUnit)}</td></tr>)}</tbody>
                </table>
              )}
            </div>
            <div className="flex justify-between items-center gap-2 pt-1">
              <span className="text-[10px] text-light-on-surface-variant">از {toPersianDigits(batchChequeAnalysis.parsedCount)} ردیف شناسایی‌شده، موارد تکراری و دارای تاریخ نامعتبر ثبت نمی‌شوند.</span>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => setBatchChequeOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
                <button
                  type="button"
                  disabled={!permissions.canManageTreasury || batchChequeAnalysis.ready.length === 0}
                  onClick={() => {
                    const parsed = batchChequeAnalysis.ready.map((cheque, idx) => ({ ...cheque, id: `chk-b-${Date.now()}-${idx}` }));
                    onBatchAddCheques(parsed);
                    setBatchChequeOpen(false);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-40 cursor-pointer"
                >
                  ثبت {toPersianDigits(batchChequeAnalysis.ready.length)} چک در خزانه
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Cheque Status Wizard */}
      {batchStatusOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="عملیات گروهی چک‌ها" onClick={() => setBatchStatusOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <div><h2 className="font-title text-[15px] font-bold">دستیار عملیات گروهی چک‌ها</h2><p className="text-[11px] text-light-on-surface-variant">عملیات روی چک‌های فهرست‌شده با فیلترهای فعلی انجام می‌شود.</p></div>
              <button type="button" onClick={() => setBatchStatusOpen(false)} className="p-1 rounded-lg hover:bg-light-surface-container cursor-pointer"><span className="material-symbols-outlined">close</span></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">تعداد چک‌های مشمول</div><div className="text-lg font-bold tabular-nums">{toPersianDigits(filteredCheques.length)}</div></div>
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">جمع مبلغ</div><div className="text-sm font-bold tabular-nums sensitive-money">{formatMoney(filteredCheques.reduce((sum, ch) => sum + ch.amount, 0), currencyUnit)}</div></div>
            </div>
            <label className="flex flex-col gap-1.5"><span className="font-semibold">وضعیت مقصد</span><select value={batchTargetStatus} onChange={(e) => setBatchTargetStatus(e.target.value as ChequeItem['status'])} className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"><option value="پاس شده">پاس شده</option><option value="خرج شده">خرج شده</option><option value="برگشتی">برگشتی</option><option value="در جریان">در جریان</option><option value="سررسید نزدیک">سررسید نزدیک</option></select></label>
            <div className="max-h-40 overflow-y-auto rounded-xl border border-light-outline-variant">
              {filteredCheques.map(ch => <div key={ch.id} className="flex justify-between gap-2 p-2 border-b border-light-outline-variant last:border-0"><span className="truncate">{ch.chequeNumber} · {ch.party}</span><span className="shrink-0 font-semibold">{ch.status} ← {batchTargetStatus}</span></div>)}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setBatchStatusOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button type="button" disabled={!permissions.canManageTreasury || filteredCheques.length === 0 || filteredCheques.every(ch => ch.status === batchTargetStatus)} onClick={() => { const changed = filteredCheques.filter(ch => ch.status !== batchTargetStatus); changed.forEach(ch => onUpdateChequeStatus(ch.id, batchTargetStatus)); setBatchStatusOpen(false); }} className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-40 cursor-pointer">تأیید و اجرای عملیات گروهی ({toPersianDigits(filteredCheques.filter(ch => ch.status !== batchTargetStatus).length)})</button>
            </div>
          </div>
        </div>
      )}

      {/* Bank SMS Parser Modal */}
      {smsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setSmsOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-3 sm:p-5 flex flex-col gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">تجزیه هوشمند پیامک واریز و برداشت بانکی (SMS Parser)</h2>
            <textarea rows={3} value={smsInput} onChange={(e) => setSmsInput(e.target.value)} className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            {(() => {
              const parsed = parseBankSmsText(smsInput);
              return parsed ? (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                  <div className="font-bold">{parsed.kind} · {parsed.bankName} · مرجع {parsed.refCode}</div>
                  <div className="text-[13px] font-bold sensitive-money">{formatMoney(parsed.amountIrr, currencyUnit)}</div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onAddBankTx({
                          id: `btx-${Date.now()}`,
                          date: parsed.date,
                          bankName: parsed.bankName,
                          description: `پیامک بانکی (${parsed.refCode}): ${parsed.description}`,
                          amount: parsed.amountIrr,
                          type: parsed.kind,
                          reconciled: false,
                        });
                        setSmsOpen(false);
                      }}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                    >
                      ثبت در گردش بانکی و صف تطبیق
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-rose-600">مبلغ معتبر در متن پیامک شناسایی نشد.</div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Fund Transfer Modal */}
      {transferOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setTransferOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onFundTransfer(txFrom, txTo, Math.max(1000, Number(txAmt) || 0), txNote);
              setTransferOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]"
          >
            <h2 className="font-title text-[15px] font-bold">انتقال وجه بین صندوق، بانک و تنخواه</h2>
            <select value={txFrom} onChange={(e) => setTxFrom(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <option value="صندوق مرکزی (۱۰۱۰۱)">از: صندوق مرکزی (۱۰۱۰۱)</option>
              <option value="بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)">از: بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)</option>
            </select>
            <select value={txTo} onChange={(e) => setTxTo(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <option value="بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)">به: بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)</option>
              <option value="صندوق مرکزی (۱۰۱۰۱)">به: صندوق مرکزی (۱۰۱۰۱)</option>
              <option value="تنخواه‌گردان دفتر تهران (۱۰۱۰۲)">به: تنخواه‌گردان دفتر تهران (۱۰۱۰۲)</option>
            </select>
            <input type="number" min={1000} value={txAmt} onChange={(e) => setTxAmt(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            <input type="text" value={txNote} onChange={(e) => setTxNote(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">ثبت سند انتقال</button>
            </div>
          </form>
        </div>
      )}

      {/* Cash Shift Close Modal */}
      {shiftOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setShiftOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">بستن شیفت صندوق و تطبیق موجودی نقد (Z-Report)</h2>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container space-y-1">
              <div className="flex justify-between">
                <span>موجودی دفتری صندوق (۱۰۱۰۱):</span>
                <strong className="sensitive-money">{formatMoney(22_500_000, currencyUnit)}</strong>
              </div>
              <div className="flex justify-between">
                <span>موجودی شمارش‌شده فیزیکی:</span>
                <strong className="sensitive-money">{formatMoney(Number(shiftCountedCash) || 0, currencyUnit)}</strong>
              </div>
              <div className="flex justify-between border-t border-light-outline-variant pt-1">
                <span>کسری / اضافی صندوق:</span>
                <strong className="sensitive-money">{formatMoney((Number(shiftCountedCash) || 0) - 22_500_000, currencyUnit)}</strong>
              </div>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">مبلغ شمارش‌شده نقد در دخل (ریال)</span>
              <input type="number" value={shiftCountedCash} onChange={(e) => setShiftCountedCash(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShiftOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">بستن</button>
              <button
                type="button"
                onClick={() => {
                  onAddBankTx({
                    id: `btx-shift-${Date.now()}`,
                    date: getTodayShamsi(),
                    bankName: 'صندوق مرکزی',
                    description: `بستن شیفت صندوق (شمارش: ${toPersianDigits(Number(shiftCountedCash) || 0)})`,
                    amount: Number(shiftCountedCash) || 0,
                    type: 'واریز',
                    reconciled: true,
                  });
                  setShiftOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
              >
                ثبت نهایی و بستن شیفت
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
