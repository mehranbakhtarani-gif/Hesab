import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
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
  onImportJournals: (entries: JournalEntry[]) => void;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  employees: EmployeeRecord[];
  onAddEmployee: (emp: EmployeeRecord) => void;
  costCenters: CostCenterRecord[];
  onAddCostCenter: (center: CostCenterRecord) => void;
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
  onImportJournals,
  journals,
  invoices,
  inventory,
  cheques,
  parties,
  employees,
  onAddEmployee,
  costCenters,
  onAddCostCenter,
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
  const [accountImportOpen, setAccountImportOpen] = useState(false);
  const [accountImportRows, setAccountImportRows] = useState<Record<string, unknown>[]>([]);
  const [accountImportHeaders, setAccountImportHeaders] = useState<string[]>([]);
  const [accountImportMap, setAccountImportMap] = useState<Record<string, string>>({});
  const [accountImportError, setAccountImportError] = useState('');
  const [accountImportFile, setAccountImportFile] = useState('');
  const [voucherImportOpen, setVoucherImportOpen] = useState(false);
  const [voucherImportRows, setVoucherImportRows] = useState<Record<string, unknown>[]>([]);
  const [voucherImportHeaders, setVoucherImportHeaders] = useState<string[]>([]);
  const [voucherImportMap, setVoucherImportMap] = useState<Record<string, string>>({});
  const [voucherImportFile, setVoucherImportFile] = useState('');
  const [voucherImportError, setVoucherImportError] = useState('');



  // Commercial modal/form state
  const [cotageNumber, setCotageNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [goodsDesc, setGoodsDesc] = useState('');
  const [foreignTotal, setForeignTotal] = useState('12000');

  // Corporate tabs
  const [corpTab, setCorpTab] = useState<'payroll' | 'cost_centers'>('payroll');
  const [empName, setEmpName] = useState('');
  const [empSalary, setEmpSalary] = useState('240000000');
  const [employeeImportOpen, setEmployeeImportOpen] = useState(false);
  const [employeeImportRows, setEmployeeImportRows] = useState<Record<string, unknown>[]>([]);
  const [employeeImportHeaders, setEmployeeImportHeaders] = useState<string[]>([]);
  const [employeeImportMap, setEmployeeImportMap] = useState<Record<string, string>>({});
  const [employeeImportFile, setEmployeeImportFile] = useState('');
  const [employeeImportError, setEmployeeImportError] = useState('');
  const [costCenterImportOpen,setCostCenterImportOpen]=useState(false);
  const [costCenterImportRows,setCostCenterImportRows]=useState<Record<string,unknown>[]>([]);
  const [costCenterImportHeaders,setCostCenterImportHeaders]=useState<string[]>([]);
  const [costCenterImportMap,setCostCenterImportMap]=useState<Record<string,string>>({});
  const [costCenterImportFile,setCostCenterImportFile]=useState('');
  const [costCenterImportError,setCostCenterImportError]=useState('');




  const employeeImportFields=[
    {key:'code',label:'کد پرسنلی',aliases:['personnel code','personnelcode','کد پرسنلی','کد کارمند','کد']},
    {key:'name',label:'نام و نام خانوادگی',aliases:['name','full name','fullname','نام','نام و نام خانوادگی','نام پرسنل']},
    {key:'nationalId',label:'کد ملی',aliases:['national id','nationalid','کد ملی','شماره ملی']},
    {key:'department',label:'واحد سازمانی',aliases:['department','واحد','واحد سازمانی','دپارتمان']},
    {key:'role',label:'عنوان شغلی',aliases:['role','role title','title','عنوان شغلی','سمت']},
    {key:'salary',label:'حقوق پایه ماهانه',aliases:['salary','base salary','حقوق پایه','حقوق پایه ماهانه','حقوق']},
    {key:'housing',label:'حق مسکن',aliases:['housing','housing allowance','حق مسکن']},
    {key:'grocery',label:'بن خواربار',aliases:['grocery','grocery bonus','بن','بن خواربار']},
    {key:'children',label:'تعداد فرزند',aliases:['children','children count','تعداد فرزند','فرزند']},
    {key:'overtime',label:'ساعت اضافه‌کاری',aliases:['overtime','overtime hours','overtimehours','اضافه کاری','ساعت اضافه کاری','ساعت اضافه‌کاری']},
    {key:'active',label:'وضعیت فعالیت',aliases:['active','status','وضعیت','فعال']},
  ];
  const normalizeEmployeeHeader=(v:string)=>v.toLowerCase().replace(/[ي]/g,'ی').replace(/[ك]/g,'ک').replace(/[\u200c\s_\-]/g,'').trim();
  const costCenterImportFields=[
    {key:'code',label:'کد مرکز هزینه',aliases:['code','cost center code','costcenter code','کد','کد مرکز هزینه']},
    {key:'name',label:'نام مرکز هزینه',aliases:['name','cost center','cost center name','نام','نام مرکز هزینه','عنوان']},
    {key:'manager',label:'مسئول',aliases:['manager','owner','مسئول','مدیر']},
    {key:'budget',label:'بودجه ماهانه ریال',aliases:['budget','monthly budget','monthlybudgetirr','بودجه','بودجه ماهانه']},
    {key:'actual',label:'هزینه واقعی ریال',aliases:['actual','actual expense','actualexpenseirr','هزینه واقعی','عملکرد']},
    {key:'status',label:'وضعیت',aliases:['status','وضعیت']}
  ];
  const costCenterImportCandidates=useMemo(()=>costCenterImportRows.map((row,index)=>{
    const cell=(key:string)=>String(row[costCenterImportMap[key]??'']??'').trim();
    const status=cell('status');
    return {id:`cost-center-import-${index}`,code:cell('code')||`CC-IMP-${index+1}`,name:cell('name'),manager:cell('manager')||'تعیین‌نشده',monthlyBudgetIrr:employeeImportNumber(row[costCenterImportMap.budget??'']),actualExpenseIrr:employeeImportNumber(row[costCenterImportMap.actual??'']),status:status.includes('بسته')||status.toLowerCase()==='closed'?'بسته':'فعال'} as CostCenterRecord;
  }),[costCenterImportRows,costCenterImportMap]);
  const costCenterImportDuplicateCount=useMemo(()=>{
    const codes=new Set(costCenters.map(c=>c.code.trim().toLowerCase()));
    const names=new Set(costCenters.map(c=>c.name.trim().toLowerCase()));
    const seenCodes=new Set<string>(),seenNames=new Set<string>();
    return costCenterImportCandidates.filter(center=>{
      const code=center.code.trim().toLowerCase(),name=center.name.trim().toLowerCase();
      const invalid=!name||center.monthlyBudgetIrr<0||center.actualExpenseIrr<0||codes.has(code)||seenCodes.has(code)||names.has(name)||seenNames.has(name);
      seenCodes.add(code);seenNames.add(name);return invalid;
    }).length;
  },[costCenterImportCandidates,costCenters]);
  const readCostCenterImportFile=async(file?:File)=>{
    if(!file)return;
    try{
      setCostCenterImportError('');
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
      const sheet=wb.Sheets[wb.SheetNames[0]];
      if(!sheet)throw new Error('برگه‌ای در فایل وجود ندارد.');
      const rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:''});
      if(!rows.length)throw new Error('فایل ردیف داده ندارد.');
      const headers=Object.keys(rows[0]),map:Record<string,string>={};
      costCenterImportFields.forEach(field=>{const match=headers.find(h=>field.aliases.some(a=>normalizeEmployeeHeader(a)===normalizeEmployeeHeader(h)));if(match)map[field.key]=match;});
      if(!map.name)throw new Error('ستون نام مرکز هزینه باید مشخص باشد.');
      setCostCenterImportRows(rows);setCostCenterImportHeaders(headers);setCostCenterImportMap(map);setCostCenterImportFile(file.name);
    }catch(error){setCostCenterImportError(error instanceof Error?error.message:'خواندن فایل ناموفق بود.');setCostCenterImportRows([]);setCostCenterImportHeaders([]);setCostCenterImportFile('');}
  };
  const commitCostCenterImport=()=>{
    const codes=new Set(costCenters.map(c=>c.code.trim().toLowerCase()));
    const names=new Set(costCenters.map(c=>c.name.trim().toLowerCase()));
    const seenCodes=new Set<string>(),seenNames=new Set<string>();
    const valid=costCenterImportCandidates.filter(center=>{
      const code=center.code.trim().toLowerCase(),name=center.name.trim().toLowerCase();
      if(!name||center.monthlyBudgetIrr<0||center.actualExpenseIrr<0||codes.has(code)||seenCodes.has(code)||names.has(name)||seenNames.has(name))return false;
      seenCodes.add(code);seenNames.add(name);return true;
    }).map((center,index)=>({...center,id:`cost-center-import-${Date.now()}-${index}`}));
    valid.forEach(onAddCostCenter);
    setCostCenterImportOpen(false);setCostCenterImportRows([]);setCostCenterImportHeaders([]);setCostCenterImportMap({});setCostCenterImportFile('');
  };
  const normalizeEmployeeDigits=(v:unknown)=>String(v??'').replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).trim();
  const employeeImportNumber=(v:unknown)=>{
    const raw=normalizeEmployeeDigits(v).replace(/[,،٬\s]/g,'').replace(/ریال|تومان/g,'').trim();
    const n=Number(raw);return Number.isFinite(n)?n:0;
  };
  const employeeImportCandidates=useMemo(()=>employeeImportRows.map((row,index)=>{
    const cell=(key:string)=>String(row[employeeImportMap[key]??'']??'').trim();
    const code=normalizeEmployeeDigits(cell('code'))||`IMP-E-${index+1}`;
    const rawActive=cell('active').toLowerCase();
    const active=rawActive?!(rawActive.includes('غیرفعال')||rawActive.includes('inactive')||rawActive==='0'||rawActive==='false'||rawActive.includes('مسدود')):true;
    return {
      id:`employee-import-${index}`,personnelCode:code,fullName:cell('name'),nationalId:normalizeEmployeeDigits(cell('nationalId')),
      department:cell('department')||'عمومی',roleTitle:cell('role')||'کارمند',
      baseMonthlySalaryIrr:employeeImportNumber(row[employeeImportMap.salary??'']),
      housingAllowanceIrr:employeeImportNumber(row[employeeImportMap.housing??'']),
      groceryBonusIrr:employeeImportNumber(row[employeeImportMap.grocery??'']),
      childrenCount:Math.max(0,Math.floor(employeeImportNumber(row[employeeImportMap.children??'']))),
      overtimeHours:Math.max(0,employeeImportNumber(row[employeeImportMap.overtime??''])),active,
    } as EmployeeRecord;
  }),[employeeImportRows,employeeImportMap]);
  const employeeImportDuplicateCount=useMemo(()=>{
    const codes=new Set(employees.map(e=>normalizeEmployeeDigits(e.personnelCode).toLowerCase()));
    const ids=new Set(employees.filter(e=>e.nationalId).map(e=>normalizeEmployeeDigits(e.nationalId)));
    const seenCodes=new Set<string>(),seenIds=new Set<string>();
    return employeeImportCandidates.filter(e=>{
      const code=normalizeEmployeeDigits(e.personnelCode).toLowerCase(),nid=normalizeEmployeeDigits(e.nationalId);
      const duplicate=!e.fullName||e.baseMonthlySalaryIrr<=0||codes.has(code)||seenCodes.has(code)||!!(nid&&(ids.has(nid)||seenIds.has(nid)));
      seenCodes.add(code);if(nid)seenIds.add(nid);return duplicate;
    }).length;
  },[employeeImportCandidates,employees]);
  const readEmployeeImportFile=async(file?:File)=>{
    if(!file)return;
    try{
      setEmployeeImportError('');
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
      const sheet=wb.Sheets[wb.SheetNames[0]];
      if(!sheet)throw new Error('برگه‌ای در فایل وجود ندارد.');
      const rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:''});
      if(!rows.length)throw new Error('فایل ردیف داده ندارد.');
      const headers=Object.keys(rows[0]),map:Record<string,string>={};
      employeeImportFields.forEach(field=>{const match=headers.find(h=>field.aliases.some(a=>normalizeEmployeeHeader(a)===normalizeEmployeeHeader(h)));if(match)map[field.key]=match;});
      if(!map.name||!map.salary)throw new Error('ستون نام پرسنل و حقوق پایه باید مشخص باشند.');
      setEmployeeImportRows(rows);setEmployeeImportHeaders(headers);setEmployeeImportMap(map);setEmployeeImportFile(file.name);
    }catch(error){setEmployeeImportError(error instanceof Error?error.message:'خواندن فایل ناموفق بود.');setEmployeeImportRows([]);setEmployeeImportHeaders([]);setEmployeeImportFile('');}
  };
  const commitEmployeeImport=()=>{
    const codes=new Set(employees.map(e=>normalizeEmployeeDigits(e.personnelCode).toLowerCase()));
    const ids=new Set(employees.filter(e=>e.nationalId).map(e=>normalizeEmployeeDigits(e.nationalId)));
    const seenCodes=new Set<string>(),seenIds=new Set<string>();
    const valid=employeeImportCandidates.filter(e=>{
      const code=normalizeEmployeeDigits(e.personnelCode).toLowerCase(),nid=normalizeEmployeeDigits(e.nationalId);
      if(!e.fullName||e.baseMonthlySalaryIrr<=0||codes.has(code)||seenCodes.has(code)||!!(nid&&(ids.has(nid)||seenIds.has(nid))))return false;
      seenCodes.add(code);if(nid)seenIds.add(nid);return true;
    }).map((e,index)=>({...e,id:`employee-import-${Date.now()}-${index}`}));
    valid.forEach(onAddEmployee);
    setEmployeeImportOpen(false);setEmployeeImportRows([]);setEmployeeImportHeaders([]);setEmployeeImportMap({});setEmployeeImportFile('');
  };

  const accountImportFields = [
    { key: 'code', label: 'کد حساب', aliases: ['code', 'account code', 'کد', 'کد حساب', 'شماره حساب'] },
    { key: 'title', label: 'عنوان حساب', aliases: ['title', 'name', 'account title', 'عنوان', 'عنوان حساب', 'نام حساب'] },
    { key: 'level', label: 'سطح حساب', aliases: ['level', 'سطح', 'سطح حساب'] },
    { key: 'category', label: 'طبقه حساب', aliases: ['category', 'طبقه', 'طبقه حساب', 'گروه حساب'] },
    { key: 'nature', label: 'ماهیت', aliases: ['nature', 'ماهیت'] },
    { key: 'parentCode', label: 'کد حساب والد', aliases: ['parent', 'parent code', 'کد والد', 'کد حساب والد', 'حساب والد'] },
  ];
  const normalizeAccountHeader = (v: string) => v.toLowerCase().replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/[\u200c\s_\-]/g, '').trim();
  const accountImportCandidates = useMemo(() => accountImportRows.map((row) => {
    const cell = (key: string) => String(row[accountImportMap[key] ?? ''] ?? '').trim();
    const code = cell('code').replace(/[۰-۹]/g, d => String(d.charCodeAt(0)-1776)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/\s/g,'');
    const rawGroup = cell('category').toLowerCase();
    const group: AccountNode['group'] = rawGroup.includes('دارایی') || rawGroup.includes('asset') ? 'دارایی' : rawGroup.includes('بدهی') || rawGroup.includes('liability') ? 'بدهی' : rawGroup.includes('سرمایه') || rawGroup.includes('equity') ? 'سرمایه' : rawGroup.includes('درآمد') || rawGroup.includes('revenue') ? 'درآمد' : 'هزینه';
    const rawLevel = cell('level').toLowerCase();
    const level: AccountNode['level'] = rawLevel.includes('گروه') || rawLevel.includes('group') ? 'group' : rawLevel.includes('کل') || rawLevel.includes('kol') ? 'kol' : rawLevel.includes('معین') || rawLevel.includes('moein') ? 'moein' : code.length <= 1 ? 'group' : code.length <= 3 ? 'kol' : 'moein';
    const rawNature = cell('nature');
    const normalSide: AccountNode['normalSide'] = rawNature.includes('بستانکار') || rawNature.toLowerCase().includes('credit') ? 'بس' : rawNature.includes('بدهکار') || rawNature.toLowerCase().includes('debit') ? 'بد' : group === 'دارایی' || group === 'هزینه' ? 'بد' : 'بس';
    return { code, title: cell('title'), level, group, normalSide, parentCode: cell('parentCode').replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)) || undefined };
  }), [accountImportRows, accountImportMap]);
  const accountImportDuplicateCount = useMemo(() => {
    const existing = new Set(accounts.map(a => a.code));
    const seen = new Set<string>();
    return accountImportCandidates.filter(a => {
      const duplicate = !a.code || !a.title || existing.has(a.code) || seen.has(a.code);
      if (a.code) seen.add(a.code);
      return duplicate;
    }).length;
  }, [accountImportCandidates, accounts]);
  const readAccountImportFile = async (file?: File) => {
    if (!file) return;
    try {
      setAccountImportError('');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) throw new Error('برگه‌ای در فایل وجود ندارد.');
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (!rows.length) throw new Error('فایل ردیف داده ندارد.');
      const headers = Object.keys(rows[0]), map: Record<string,string> = {};
      accountImportFields.forEach(field => {
        const match = headers.find(header => field.aliases.some(alias => normalizeAccountHeader(alias) === normalizeAccountHeader(header)));
        if (match) map[field.key] = match;
      });
      if (!map.code || !map.title) throw new Error('ستون کد و عنوان حساب باید مشخص باشند.');
      setAccountImportRows(rows); setAccountImportHeaders(headers); setAccountImportMap(map); setAccountImportFile(file.name);
    } catch (error) {
      setAccountImportError(error instanceof Error ? error.message : 'خواندن فایل ناموفق بود.');
      setAccountImportRows([]); setAccountImportHeaders([]); setAccountImportFile('');
    }
  };
  const commitAccountImport = () => {
    const existing = new Set(accounts.map(a => a.code));
    const seen = new Set<string>();
    const valid = accountImportCandidates.filter(a => {
      if (!a.code || !a.title || existing.has(a.code) || seen.has(a.code)) return false;
      seen.add(a.code); return true;
    });
    const allCodes = new Set([...existing, ...valid.map(a => a.code)]);
    const withValidParents = valid.filter(a => !a.parentCode || allCodes.has(a.parentCode));
    withValidParents.forEach(({parentCode, ...node}) => onAddAccount({...node, parentCode}));
    setAccountImportOpen(false); setAccountImportRows([]); setAccountImportHeaders([]); setAccountImportMap({}); setAccountImportFile('');
  };


  const voucherImportFields = [
    {key:'groupKey',label:'شماره سند',aliases:['شماره سند','گروه سند','سند','voucher','voucher number','doc']},
    {key:'date',label:'تاریخ سند',aliases:['تاریخ','تاریخ سند','date']},
    {key:'accountCode',label:'کد حساب',aliases:['کد حساب','کد معین','حساب','account code','account']},
    {key:'description',label:'شرح آرتیکل',aliases:['شرح','شرح آرتیکل','شرح سند','description','memo']},
    {key:'debit',label:'بدهکار',aliases:['بدهکار','مبلغ بدهکار','debit','dr']},
    {key:'credit',label:'بستانکار',aliases:['بستانکار','مبلغ بستانکار','credit','cr']},
    {key:'partyName',label:'طرف‌حساب',aliases:['طرف حساب','طرف‌حساب','تفصیلی','شخص','party','customer']},
  ];
  const normalizeVoucherHeader = (v:string) => v.toLowerCase().replace(/[ي]/g,'ی').replace(/[ك]/g,'ک').replace(/[\u200c\s_\-]/g,'').trim();
  const voucherImportGroups = useMemo(() => {
    const groups = new Map<string,{docNumber:string;date:string;description:string;lines:{accountCode:string;accountName:string;description:string;partyName?:string;debit:number;credit:number}[];invalid:boolean}>();
    voucherImportRows.forEach(row => {
      const cell=(key:string)=>String(row[voucherImportMap[key]??'']??'').trim();
      const digits=(v:string)=>v.replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632));
      const docNumber=cell('groupKey'), accountCode=digits(cell('accountCode')).replace(/\s/g,'');
      const debitRaw=digits(cell('debit')).replace(/,/g,''), creditRaw=digits(cell('credit')).replace(/,/g,'');
      const debit=Math.round(Number(debitRaw)||0), credit=Math.round(Number(creditRaw)||0);
      const account=accounts.find(a=>a.code===accountCode);
      const key=docNumber || `__invalid-${groups.size}`;
      const valid=!!docNumber && !!cell('date') && !!account && debit>=0 && credit>=0 && (debit>0 || credit>0) && !(debit>0 && credit>0);
      const line={accountCode,accountName:account?.title??'',description:cell('description')||docNumber,partyName:cell('partyName')||undefined,debit,credit};
      const current=groups.get(key);
      if(current){current.lines.push(line);current.invalid ||= !valid;}
      else groups.set(key,{docNumber,date:cell('date'),description:cell('description')||`سند وارداتی ${docNumber}`,lines:[line],invalid:!valid});
    });
    const output:JournalEntry[]=[];
    let invalidCount=0,duplicateCount=0;
    groups.forEach(group=>{
      const debit=group.lines.reduce((s,l)=>s+l.debit,0), credit=group.lines.reduce((s,l)=>s+l.credit,0);
      const invalid=group.invalid || group.lines.length<2 || Math.abs(debit-credit)>1 || journals.some(j=>j.docNumber===group.docNumber);
      if(invalid){invalidCount++;if(journals.some(j=>j.docNumber===group.docNumber))duplicateCount++;return;}
      const first=group.lines[0];
      output.push({id:`imp-voucher-${group.docNumber}`,docNumber:group.docNumber,date:group.date,description:group.description,accountCode:first.accountCode,accountName:first.accountName,partyName:first.partyName,debit,credit,status:'پیش‌نویس',lineItems:group.lines});
    });
    return {entries:output,invalidCount,duplicateCount,total:groups.size};
  },[voucherImportRows,voucherImportMap,accounts,journals]);
  const readVoucherImportFile=async(file?:File)=>{
    if(!file)return;
    try{
      setVoucherImportError('');
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
      const sheet=wb.Sheets[wb.SheetNames[0]];
      if(!sheet)throw new Error('برگه‌ای در فایل وجود ندارد.');
      const rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:''});
      if(!rows.length)throw new Error('فایل ردیف داده ندارد.');
      const headers=Object.keys(rows[0]),map:Record<string,string>={};
      voucherImportFields.forEach(field=>{const match=headers.find(h=>field.aliases.some(a=>normalizeVoucherHeader(a)===normalizeVoucherHeader(h)));if(match)map[field.key]=match;});
      if(!map.groupKey||!map.date||!map.accountCode||!map.debit||!map.credit)throw new Error('ستون‌های شماره سند، تاریخ، کد حساب، بدهکار و بستانکار الزامی‌اند.');
      setVoucherImportRows(rows);setVoucherImportHeaders(headers);setVoucherImportMap(map);setVoucherImportFile(file.name);
    }catch(error){setVoucherImportError(error instanceof Error?error.message:'خواندن فایل ناموفق بود.');setVoucherImportRows([]);setVoucherImportHeaders([]);setVoucherImportFile('');}
  };
  const commitVoucherImport=()=>{
    if(!voucherImportGroups.entries.length)return;
    onImportJournals(voucherImportGroups.entries);
    setVoucherImportOpen(false);setVoucherImportRows([]);setVoucherImportHeaders([]);setVoucherImportMap({});setVoucherImportFile('');
  };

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
              <button type="button" onClick={()=>setVoucherImportOpen(true)} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer">ورود گروهی اسناد</button>
              <button type="button" onClick={() => setAccountImportOpen(true)} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer">ورود گروهی از Excel</button>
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

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 text-[12px]">
            <input
              type="text"
              value={accSearch}
              onChange={(e) => setAccSearch(e.target.value)}
              placeholder="جستجوی کد یا عنوان حساب..."
              className="md:col-span-5 px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <input
              type="text"
              dir="ltr"
              value={newAccCode}
              onChange={(e) => setNewAccCode(e.target.value)}
              placeholder="کد معین جدید (مثلاً 10409)"
              className="md:col-span-2 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
            <input
              type="text"
              value={newAccTitle}
              onChange={(e) => setNewAccTitle(e.target.value)}
              placeholder="عنوان حساب جدید..."
              className="md:col-span-3 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
            />
            <select
              value={newAccGroup}
              onChange={(e) => setNewAccGroup(e.target.value as AccountNode['group'])}
              className="md:col-span-1 px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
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
              className="md:col-span-1 px-2.5 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
            >
              افزودن
            </button>
          </div>
        </article>

        {voucherImportOpen && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={()=>setVoucherImportOpen(false)}>
            <div onClick={e=>e.stopPropagation()} className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-3 sm:p-5 flex flex-col gap-3 text-[12px]">
              <h2 className="font-title text-[15px] font-bold">ورود گروهی اسناد حسابداری</h2>
              <p className="text-light-on-surface-variant">ردیف‌های هم‌شماره یک سند می‌سازند. کد حساب باید در کدینگ موجود باشد و جمع بدهکار و بستانکار هر سند برابر باشد. اسناد واردشده به‌صورت پیش‌نویس ذخیره می‌شوند.</p>
              <label className="rounded-xl border border-dashed border-light-outline-variant p-3 flex flex-col gap-1"><span>انتخاب فایل Excel / CSV</span><input type="file" accept=".xlsx,.xls,.csv" onChange={e=>readVoucherImportFile(e.target.files?.[0])}/>{voucherImportFile&&<span>{voucherImportFile} · {toPersianDigits(voucherImportRows.length)} ردیف</span>}{voucherImportError&&<span className="text-rose-600">{voucherImportError}</span>}</label>
              {voucherImportHeaders.length>0&&<>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3">{voucherImportFields.map(field=><label key={field.key} className="flex flex-col gap-1 text-[10px]"><span>{field.label}</span><select value={voucherImportMap[field.key]??''} onChange={e=>setVoucherImportMap(prev=>({...prev,[field.key]:e.target.value}))} className="min-w-0 px-2 py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low"><option value="">— انتخاب نشده —</option>{voucherImportHeaders.map(h=><option key={h} value={h}>{h}</option>)}</select></label>)}</div>
                <div className="flex flex-wrap gap-4"><span className="text-emerald-700">اسناد تراز و قابل ثبت: {toPersianDigits(voucherImportGroups.entries.length)}</span><span className="text-rose-700">نامعتبر / نامتوازن: {toPersianDigits(voucherImportGroups.invalidCount)}</span><span className="text-amber-700">شماره تکراری: {toPersianDigits(voucherImportGroups.duplicateCount)}</span></div>
                <div className="max-h-32 overflow-auto border border-light-outline-variant rounded-lg">{voucherImportGroups.entries.slice(0,6).map(entry=><div key={entry.id} className="px-2.5 py-1.5 border-b border-light-outline-variant">{entry.docNumber} · {entry.description} · {toPersianDigits(entry.debit)} ریال</div>)}</div>
              </>}
              <div className="flex justify-end gap-2"><button type="button" onClick={()=>setVoucherImportOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container">انصراف</button><button type="button" disabled={!voucherImportGroups.entries.length} onClick={commitVoucherImport} className="px-4 py-1.5 rounded-lg bg-light-primary text-white disabled:opacity-40">ثبت {toPersianDigits(voucherImportGroups.entries.length)} سند پیش‌نویس</button></div>
            </div>
          </div>
        )}
        {accountImportOpen && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setAccountImportOpen(false)}>
            <div onClick={e => e.stopPropagation()} className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-3 sm:p-5 flex flex-col gap-3 text-[12px]">
              <h2 className="font-title text-[15px] font-bold">ورود گروهی کدینگ حساب‌ها</h2>
              <p className="text-light-on-surface-variant">کد و عنوان الزامی است؛ کد تکراری یا حساب دارای والد تعریف‌نشده وارد نمی‌شود.</p>
              <label className="rounded-xl border border-dashed border-light-outline-variant p-3 flex flex-col gap-1"><span>انتخاب فایل Excel / CSV</span><input type="file" accept=".xlsx,.xls,.csv" onChange={e => readAccountImportFile(e.target.files?.[0])}/>{accountImportFile && <span>{accountImportFile} · {toPersianDigits(accountImportRows.length)} ردیف</span>}{accountImportError && <span className="text-rose-600">{accountImportError}</span>}</label>
              {accountImportHeaders.length>0 && <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3">{accountImportFields.map(field=><label key={field.key} className="flex flex-col gap-1 text-[10px]"><span>{field.label}</span><select value={accountImportMap[field.key]??''} onChange={e=>setAccountImportMap(prev=>({...prev,[field.key]:e.target.value}))} className="min-w-0 px-2 py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low"><option value="">— انتخاب نشده —</option>{accountImportHeaders.map(h=><option key={h} value={h}>{h}</option>)}</select></label>)}</div>
                <div className="flex gap-4"><span className="text-emerald-700">قابل ثبت: {toPersianDigits(accountImportCandidates.length-accountImportDuplicateCount)}</span><span className="text-amber-700">تکراری / ناقص: {toPersianDigits(accountImportDuplicateCount)}</span></div>
                <div className="max-h-32 overflow-auto border border-light-outline-variant rounded-lg">{accountImportCandidates.slice(0,8).map((a,i)=><div key={i} className="px-2.5 py-1.5 border-b border-light-outline-variant">{a.code} · {a.title} · {a.level}</div>)}</div>
              </>}
              <div className="flex justify-end gap-2"><button type="button" onClick={()=>setAccountImportOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container">انصراف</button><button type="button" disabled={!accountImportRows.length || accountImportCandidates.length===accountImportDuplicateCount} onClick={commitAccountImport} className="px-4 py-1.5 rounded-lg bg-light-primary text-white disabled:opacity-40">ثبت کدینگ</button></div>
            </div>
          </div>
        )}
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento overflow-x-auto">
          {employeeImportOpen && (
            <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={()=>setEmployeeImportOpen(false)}>
              <div onClick={e=>e.stopPropagation()} className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-3 sm:p-5 flex flex-col gap-3 text-[12px]">
                <div className="flex items-center justify-between"><h2 className="font-title text-[15px] font-bold">ورود گروهی اطلاعات پرسنل</h2><button type="button" onClick={()=>setEmployeeImportOpen(false)}>بستن</button></div>
                <p className="text-light-on-surface-variant">نام و حقوق پایه الزامی‌اند. کد خالی خودکار ساخته می‌شود؛ کد پرسنلی یا کد ملی تکراری ثبت نمی‌شود.</p>
                <label className="rounded-xl border border-dashed border-light-outline-variant p-3 flex flex-col gap-1"><span>انتخاب فایل Excel / CSV</span><input type="file" accept=".xlsx,.xls,.csv" onChange={e=>readEmployeeImportFile(e.target.files?.[0])}/>{employeeImportFile&&<span>{employeeImportFile} · {toPersianDigits(employeeImportRows.length)} ردیف</span>}{employeeImportError&&<span className="text-rose-600">{employeeImportError}</span>}</label>
                {employeeImportHeaders.length>0&&<>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3">{employeeImportFields.map(field=><label key={field.key} className="flex flex-col gap-1 text-[10px]"><span>{field.label}</span><select value={employeeImportMap[field.key]??''} onChange={e=>setEmployeeImportMap(prev=>({...prev,[field.key]:e.target.value}))} className="min-w-0 px-2 py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low"><option value="">— انتخاب نشده —</option>{employeeImportHeaders.map(h=><option key={h} value={h}>{h}</option>)}</select></label>)}</div>
                  <div className="flex gap-4"><span className="text-emerald-700">قابل ثبت: {toPersianDigits(employeeImportCandidates.length-employeeImportDuplicateCount)}</span><span className="text-amber-700">تکراری / ناقص: {toPersianDigits(employeeImportDuplicateCount)}</span></div>
                  <div className="max-h-32 overflow-auto rounded-lg border border-light-outline-variant">{employeeImportCandidates.slice(0,8).map((e,i)=><div key={i} className="px-2.5 py-1.5 border-b border-light-outline-variant">{e.personnelCode} · {e.fullName} · {toPersianDigits(e.baseMonthlySalaryIrr)}</div>)}</div>
                </>}
                <div className="flex justify-end gap-2"><button type="button" onClick={()=>setEmployeeImportOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container">انصراف</button><button type="button" disabled={!employeeImportRows.length||employeeImportCandidates.length===employeeImportDuplicateCount} onClick={commitEmployeeImport} className="px-4 py-1.5 rounded-lg bg-light-primary text-white disabled:opacity-40">ثبت {toPersianDigits(employeeImportCandidates.length-employeeImportDuplicateCount)} پرسنل</button></div>
              </div>
            </div>
          )}
          <table className="w-full text-right border-collapse text-[12px]">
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
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-[12px]">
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
              className="px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
            >
              ثبت پرونده واردات
            </button>
          </div>
        </article>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento overflow-x-auto">
            <h2 className="font-title text-[14px] font-bold mb-2">پرونده‌های کوتاژ و ترخیص گمرک</h2>
            <table className="w-full text-right border-collapse text-[12px]">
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
          </article>

          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento overflow-x-auto">
            <h2 className="font-title text-[14px] font-bold mb-2">سفارش‌های تولید کارمزدی (رنگرزی / بافندگی)</h2>
            <table className="w-full text-right border-collapse text-[12px]">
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
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3 overflow-x-auto">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <button type="button" onClick={()=>setEmployeeImportOpen(true)} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-semibold">ورود گروهی پرسنل از Excel</button>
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
          </div>

          <table className="w-full text-right border-collapse text-[12px]">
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
        </article>
      ) : (
        <>
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant rounded-2xl p-3 glass-bento flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div><b>مراکز هزینه</b><p className="text-[11px] text-light-on-surface-variant">ورود گروهی مراکز هزینه از فایل Excel یا CSV</p></div>
          <button type="button" onClick={()=>setCostCenterImportOpen(true)} className="px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold">ورود گروهی مراکز هزینه</button>
        </article>
        {costCenterImportOpen&&(
          <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={()=>setCostCenterImportOpen(false)}>
            <div onClick={e=>e.stopPropagation()} className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-3 sm:p-5 flex flex-col gap-3 text-[12px]">
              <div className="flex items-center justify-between"><h2 className="font-title text-[15px] font-bold">ورود گروهی مراکز هزینه و بودجه</h2><button type="button" onClick={()=>setCostCenterImportOpen(false)}>بستن</button></div>
              <p className="text-light-on-surface-variant">نام مرکز هزینه الزامی است؛ بودجه و هزینه واقعی اختیاری‌اند و در صورت ورود نباید منفی باشند. کد خالی خودکار ساخته می‌شود و کد یا نام تکراری ثبت نمی‌شود.</p>
              <label className="rounded-xl border border-dashed border-light-outline-variant p-3 flex flex-col gap-1"><span>انتخاب فایل Excel / CSV</span><input type="file" accept=".xlsx,.xls,.csv" onChange={e=>readCostCenterImportFile(e.target.files?.[0])}/>{costCenterImportFile&&<span>{costCenterImportFile} · {toPersianDigits(costCenterImportRows.length)} ردیف</span>}{costCenterImportError&&<span className="text-rose-600">{costCenterImportError}</span>}</label>
              {costCenterImportHeaders.length>0&&<>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3">{costCenterImportFields.map(field=><label key={field.key} className="flex flex-col gap-1 text-[10px]"><span>{field.label}</span><select value={costCenterImportMap[field.key]??''} onChange={e=>setCostCenterImportMap(prev=>({...prev,[field.key]:e.target.value}))} className="min-w-0 px-2 py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low"><option value="">— انتخاب نشده —</option>{costCenterImportHeaders.map(h=><option key={h} value={h}>{h}</option>)}</select></label>)}</div>
                <div className="flex flex-wrap gap-4"><span className="text-emerald-700">قابل ثبت: {toPersianDigits(costCenterImportCandidates.length-costCenterImportDuplicateCount)}</span><span className="text-amber-700">تکراری / ناقص: {toPersianDigits(costCenterImportDuplicateCount)}</span></div>
                <div className="max-h-36 overflow-auto rounded-lg border border-light-outline-variant">{costCenterImportCandidates.slice(0,8).map(center=><div key={center.id} className="px-3 py-2 border-b border-light-outline-variant last:border-0">{center.code} · {center.name||'بدون نام'} · {formatMoney(center.monthlyBudgetIrr,currencyUnit,false)}</div>)}</div>
              </>}
              <div className="flex justify-end gap-2"><button type="button" onClick={()=>setCostCenterImportOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low">انصراف</button><button type="button" disabled={!costCenterImportRows.length||costCenterImportCandidates.length===costCenterImportDuplicateCount} onClick={commitCostCenterImport} className="px-4 py-1.5 rounded-lg bg-light-primary text-white disabled:opacity-40">ثبت مراکز هزینه</button></div>
            </div>
          </div>
        )}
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
        </>
      )}
    </div>
  );
};
