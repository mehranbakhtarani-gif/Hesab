import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  formatMoney,
  getTodayShamsi,
  matchesSearchQuery,
  toPersianDigits,
} from '../data/accountingData';
import { PRICE_TIER_LABELS, parseBulkCsvProducts } from '../data/enterpriseEngines';
import { downloadCsvFile } from '../data/exportUtils';
import { buildInventoryAvailability } from '../data/inventoryAvailability';
import type { PurchaseOrderRecord } from '../data/purchaseOrders';
import { PurchaseOrdersWorkspace } from './PurchaseOrdersWorkspace';
import { loadStored, saveStored, STORAGE_KEYS } from '../data/storage';
import { useHardwareBarcodeScanner } from '../hooks/useAccountingShortcuts';
import { ColumnPreferenceMap, CurrencyUnit, InventoryItem, InvoiceRecord, PartyRecord, RbacPermissions, WarehouseMovement } from '../types';
import { LiveTableTotalsBar, TableColumnCustomizer } from './ParityOverlays';

interface InventoryWorkspaceProps {
  items: InventoryItem[];
  movements: WarehouseMovement[];
  invoices: InvoiceRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
  permissions: RbacPermissions;
  onAddMovement: (payload: {
    itemId: string;
    type: 'ورود' | 'خروج' | 'انتقال';
    qty: number;
    cartons?: number;
    bobbins?: number;
    targetWarehouse?: string;
    unitCost: number;
    referenceDoc: string;
    allowReservedReduction?: boolean;
  }) => void;
  onTransferFifo: (payload: {
    itemId: string;
    targetWarehouse: string;
    qty: number;
    cartons: number;
    bobbins: number;
    referenceDoc: string;
  }) => void;
  onUpsertItem: (item: InventoryItem) => void;
  onBulkImportItems: (items: InventoryItem[]) => void;
  onBulkAdjustPrices: (pctDelta: number, category: string) => void;
  onCreatePurchaseOrder: (input: { orderNumber: string; supplierPartyId: string; lines: Array<{ inventoryItemId: string; quantity: number; estimatedUnitCost: number }>; notes: string }) => void;
  onApprovePurchaseOrder: (orderId: string) => void;
  onOrderPurchaseOrder: (orderId: string, expectedDate: string) => void;
  onCancelPurchaseOrder: (orderId: string) => void;
  onReceivePurchaseOrder: (input: { orderId: string; inventoryItemId: string; quantity: number; unitCost: number; receivedDate: string; referenceDoc: string }) => Promise<void>;
}

export const InventoryWorkspace: React.FC<InventoryWorkspaceProps> = ({
  items,
  movements,
  invoices,
  purchaseOrders,
  parties,
  currencyUnit,
  permissions,
  onAddMovement,
  onTransferFifo,
  onUpsertItem,
  onBulkImportItems,
  onBulkAdjustPrices,
  onCreatePurchaseOrder,
  onApprovePurchaseOrder,
  onOrderPurchaseOrder,
  onCancelPurchaseOrder,
  onReceivePurchaseOrder,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('همه');
  const [warehouseFilter, setWarehouseFilter] = useState('همه');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'qty' | 'value'>('value');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState(items[0]?.id ?? '');
  const [moveType, setMoveType] = useState<'ورود' | 'خروج' | 'انتقال'>('ورود');
  const [moveQty, setMoveQty] = useState('50');
  const [moveCartons, setMoveCartons] = useState('2');
  const [moveBobbins, setMoveBobbins] = useState('24');
  const [targetWarehouse, setTargetWarehouse] = useState('انبار گمرک شهید رجایی');
  const [moveCost, setMoveCost] = useState('200000');
  const [moveRef, setMoveRef] = useState('');
  const [formErr, setFormErr] = useState('');

  // Add/Edit Product Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<InventoryItem>>({});

  // Bulk CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvPasteText, setCsvPasteText] = useState(
    'YRN-901,نخ اسپندکس ۷۰ دنیه,نخ و الیاف,انبار مرکزی FIFO,500,کیلوگرم,310000,380000,LOT-88,B-12,کره جنوبی,70D'
  );
  const [excelHeaders, setExcelHeaders] = useState<string[]>([]);
  const [excelRows, setExcelRows] = useState<unknown[][]>([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [excelColumnMap, setExcelColumnMap] = useState<Record<string, string>>({});
  const [excelReadError, setExcelReadError] = useState('');

  // Price List & Bulk % Updater Modal
  const [priceListOpen, setPriceListOpen] = useState(false);
  const [priceDeltaPct, setPriceDeltaPct] = useState('10');
  const [priceCat, setPriceCat] = useState('همه');
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reorderCoverage, setReorderCoverage] = useState<1.5 | 2 | 3>(2);

  // Stocktake & Barcode & 4-Section Kardex Modals
  const [stocktakeOpen, setStocktakeOpen] = useState(false);
  const [stocktakeItemId, setStocktakeItemId] = useState(items[0]?.id ?? '');
  const [stocktakeCounted, setStocktakeCounted] = useState('');
  const [barcodeTarget, setBarcodeTarget] = useState<InventoryItem | null>(null);
  const [kardexTarget, setKardexTarget] = useState<InventoryItem | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [colPrefs, setColPrefs] = useState<Record<string, boolean>>(() => {
    const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
    return all.inventory ?? { warehouse: true, fifoUnitCost: true, status: true };
  });

  const excelProductFields = [
    { key: 'sku', label: 'کد کالا', aliases: ['sku', 'کد کالا', 'کد', 'بارکد'] },
    { key: 'name', label: 'نام کالا', aliases: ['name', 'نام کالا', 'نام', 'شرح کالا'] },
    { key: 'category', label: 'دسته‌بندی', aliases: ['category', 'دسته', 'دسته بندی', 'گروه کالا'] },
    { key: 'warehouse', label: 'انبار', aliases: ['warehouse', 'انبار'] },
    { key: 'qty', label: 'موجودی', aliases: ['qty', 'quantity', 'موجودی', 'تعداد', 'وزن'] },
    { key: 'unit', label: 'واحد', aliases: ['unit', 'واحد'] },
    { key: 'cost', label: 'بهای FIFO', aliases: ['cost', 'fifo', 'بهای خرید', 'فی خرید', 'بهای fifo'] },
    { key: 'sale', label: 'قیمت عمده', aliases: ['sale', 'price', 'قیمت عمده', 'فی فروش'] },
    { key: 'lot', label: 'لات', aliases: ['lot', 'لات', 'سری ساخت'] },
    { key: 'shelf', label: 'قفسه', aliases: ['shelf', 'قفسه'] },
    { key: 'country', label: 'کشور سازنده', aliases: ['country', 'کشور'] },
    { key: 'denier', label: 'دنیه', aliases: ['denier', 'دنیه'] },
  ];
  const normalizeExcelHeader = (value: string) => value.toLowerCase().replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/[\s_\-]/g, '').trim();
  const excelPreview = useMemo(() => {
    if (!excelRows.length) return { parsed: [] as InventoryItem[], duplicates: 0, invalid: 0 };
    const idx = (key: string) => excelHeaders.indexOf(excelColumnMap[key] ?? '');
    const quote = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const csv = excelRows.map((row) => {
      const val = (key: string) => { const i = idx(key); return i >= 0 ? row[i] ?? '' : ''; };
      return [
        val('sku'), val('name'), val('category'), val('warehouse'), val('qty'), val('unit'),
        val('cost'), val('sale'), val('lot'), val('shelf'), val('country'), val('denier'),
      ].map(quote).join(',');
    }).join('\n');
    const parsed = parseBulkCsvProducts(csv).map((item, i) => ({ ...item, id: `inv-xlsx-${i}` }));
    const existingSkus = new Set(items.map((item) => item.sku.trim().toLowerCase()));
    const seen = new Set<string>();
    let duplicates = 0;
    for (const item of parsed) {
      const sku = item.sku.trim().toLowerCase();
      if (existingSkus.has(sku) || seen.has(sku)) duplicates++;
      seen.add(sku);
    }
    const invalid = excelRows.length - parsed.length;
    return { parsed, duplicates, invalid };
  }, [excelRows, excelHeaders, excelColumnMap, items]);
  const handleExcelFile = async (file?: File) => {
    if (!file) return;
    setExcelReadError('');
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) throw new Error('برگه‌ای در فایل وجود ندارد.');
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[firstSheet], { header: 1, defval: '' });
      const headers = (matrix[0] ?? []).map((value) => String(value ?? '').trim());
      const rows = matrix.slice(1).filter((row) => row.some((value) => String(value ?? '').trim() !== ''));
      if (!headers.length || !rows.length) throw new Error('فایل فاقد سطر عنوان یا داده است.');
      const map: Record<string, string> = {};
      for (const field of excelProductFields) {
        const match = headers.find((header) => field.aliases.some((alias) => normalizeExcelHeader(alias) === normalizeExcelHeader(header)));
        if (match) map[field.key] = match;
      }
      setExcelHeaders(headers);
      setExcelRows(rows);
      setExcelColumnMap(map);
      setExcelFileName(file.name);
    } catch (error) {
      setExcelReadError(error instanceof Error ? error.message : 'خواندن فایل ناموفق بود.');
      setExcelHeaders([]);
      setExcelRows([]);
      setExcelFileName('');
    }
  };

  const toggleCol = (key: string) => {
    setColPrefs((prev) => {
      const next = { ...prev, [key]: prev[key] === false };
      const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
      saveStored(STORAGE_KEYS.columnPrefs, { ...all, inventory: next });
      return next;
    });
  };

  useHardwareBarcodeScanner(true, (code) => {
    const norm = code.toLowerCase();
    const matched = items.find(
      (i) => i.sku.toLowerCase() === norm || (i.barcode ?? '').toLowerCase() === norm
    );
    if (matched) {
      setSearch(matched.sku);
      setKardexTarget(matched);
    } else {
      setSearch(code);
    }
  });

  const categories = useMemo(
    () => ['همه', ...Array.from(new Set(items.map((i) => i.category)))],
    [items]
  );
  const warehouses = useMemo(
    () => ['همه', ...Array.from(new Set(items.map((i) => i.warehouse)))],
    [items]
  );
  const availabilityByItem = useMemo(
    () => buildInventoryAvailability(items, invoices),
    [items, invoices]
  );

  const stocktakeTarget = items.find((item) => item.id === stocktakeItemId);
  const stocktakeCountValue = stocktakeCounted.trim() === '' ? NaN : Number(stocktakeCounted);
  const stocktakeDiff = stocktakeTarget && Number.isFinite(stocktakeCountValue)
    ? stocktakeCountValue - stocktakeTarget.qtyOnHand
    : 0;
  const stocktakeEstimatedValue = stocktakeTarget
    ? Math.abs(stocktakeDiff) * stocktakeTarget.fifoUnitCost
    : 0;
  const stocktakeAvailability = stocktakeTarget ? availabilityByItem[stocktakeTarget.id] : undefined;

  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      if (categoryFilter !== 'همه' && item.category !== categoryFilter) return false;
      if (warehouseFilter !== 'همه' && item.warehouse !== warehouseFilter) return false;
      if (onlyLowStock && (availabilityByItem[item.id]?.available ?? item.qtyOnHand) > item.reorderPoint) return false;
      if (search.trim()) {
        const blob = `${item.sku} ${item.barcode ?? ''} ${item.name} ${item.category} ${item.warehouse} ${item.lotNumber}`;
        if (!matchesSearchQuery(blob, search)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'fa');
      if (sortBy === 'qty') return b.qtyOnHand - a.qtyOnHand;
      return b.totalValue - a.totalValue;
    });
  }, [items, categoryFilter, warehouseFilter, onlyLowStock, search, sortBy, availabilityByItem]);

  const totalInventoryValue = filteredItems.reduce((s, i) => s + i.totalValue, 0);
  const lowStockItems = useMemo(() => items.filter((i) => (availabilityByItem[i.id]?.available ?? i.qtyOnHand) <= i.reorderPoint).sort((a, b) => ((availabilityByItem[a.id]?.available ?? a.qtyOnHand) - a.reorderPoint) - ((availabilityByItem[b.id]?.available ?? b.qtyOnHand) - b.reorderPoint)), [items, availabilityByItem]);
  const lowStockCount = lowStockItems.length;
  const getSuggestedReorderQty = (item: InventoryItem) => Math.max(0, Math.ceil(Math.max(item.reorderPoint * reorderCoverage, item.maxStockLevel ?? 0) - (availabilityByItem[item.id]?.available ?? item.qtyOnHand)));
  const hasFilters =
    Boolean(search.trim()) ||
    categoryFilter !== 'همه' ||
    warehouseFilter !== 'همه' ||
    onlyLowStock;

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('همه');
    setWarehouseFilter('همه');
    setOnlyLowStock(false);
    setSortBy('value');
  };

  const handleSubmitMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(moveQty);
    const cost = Number(moveCost);
    const item = items.find((i) => i.id === selectedItemId);
    if (!item || !Number.isFinite(qty) || qty <= 0 || (moveType !== 'انتقال' && (!Number.isFinite(cost) || cost <= 0))) {
      setFormErr('کالا، تعداد مثبت و بهای تمام‌شده معتبر را وارد کنید.');
      return;
    }
    const availableQty = availabilityByItem[item.id]?.available ?? item.qtyOnHand;
    if ((moveType === 'خروج' || moveType === 'انتقال') && qty > availableQty) {
      setFormErr(`موجودی آزاد پس از کسر رزروها کافی نیست؛ قابل مصرف یا انتقال: ${toPersianDigits(availableQty)} ${item.unit}.`);
      return;
    }
    if (moveType === 'انتقال') {
      if (!targetWarehouse.trim() || targetWarehouse.trim() === item.warehouse) {
        setFormErr('انبار مقصد باید با انبار مبدأ متفاوت باشد.');
        return;
      }
      const cartons = Number(moveCartons) || 0;
      const bobbins = Number(moveBobbins) || 0;
      if (cartons < 0 || bobbins < 0 || cartons > item.cartonCount || bobbins > (item.bobbinCount ?? 0)) {
        setFormErr('تعداد کارتن یا بوبین انتقالی از موجودی مبدأ بیشتر است.');
        return;
      }
      onTransferFifo({
        itemId: item.id, targetWarehouse: targetWarehouse.trim(), qty, cartons, bobbins,
        referenceDoc: moveRef.trim() || `WH-${getTodayShamsi()}`,
      });
    } else {
      onAddMovement({
        itemId: item.id,
        type: moveType,
        qty,
        cartons: Number(moveCartons) || 0,
        bobbins: Number(moveBobbins) || 0,
        unitCost: cost,
        referenceDoc: moveRef.trim() || `WH-${getTodayShamsi()}`,
      });
    }
    setModalOpen(false);
    setFormErr('');
    setMoveRef('');
  };

  return (
    <div className="flex flex-col gap-3.5">
      <PurchaseOrdersWorkspace
        orders={purchaseOrders}
        inventory={items}
        parties={parties}
        permissions={permissions}
        onCreate={onCreatePurchaseOrder}
        onApprove={onApprovePurchaseOrder}
        onOrder={onOrderPurchaseOrder}
        onCancel={onCancelPurchaseOrder}
        onReceive={onReceivePurchaseOrder}
      />
      {/* Header & Filters */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">مدیریت انبار مرکزی و بهای تمام‌شده FIFO</h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              ارزش موجودی فیلترشده:{' '}
              <span className="font-bold sensitive-money">{formatMoney(totalInventoryValue, currencyUnit)}</span> ·{' '}
              {toPersianDigits(lowStockCount)} قلم کالا در آستانه نقطه سفارش
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TableColumnCustomizer
              columns={[
                { key: 'warehouse', label: 'نام انبار' },
                { key: 'fifoUnitCost', label: 'بهای واحد FIFO' },
                { key: 'status', label: 'وضعیت نقطه سفارش' },
              ]}
              visibleMap={colPrefs}
              onToggleColumn={toggleCol}
              onResetDefaults={() => {
                const def = { warehouse: true, fifoUnitCost: true, status: true };
                setColPrefs(def);
                const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
                saveStored(STORAGE_KEYS.columnPrefs, { ...all, inventory: def });
              }}
            />
            <button
              type="button"
              disabled={!permissions.canEditInventory}
              onClick={() => {
                setEditingProduct({
                  sku: `SKU-${100 + items.length}`,
                  name: '',
                  category: 'نخ و منسوجات',
                  warehouse: 'انبار مرکزی FIFO',
                  shelfLocation: 'A-01',
                  originCountry: 'ایران',
                  denier: '150/48',
                  unit: 'کیلوگرم',
                  qtyOnHand: 0,
                  reorderPoint: 100,
                  maxStockLevel: 2000,
                  fifoUnitCost: 220_000,
                  purchasePrice: 220_000,
                  salePriceWholesale: 265_000,
                  salePricePartner: 255_000,
                  salePriceRetail: 290_000,
                  salePriceVip: 245_000,
                  lotNumber: 'LOT-1404',
                  cartonCount: 0,
                  bobbinCount: 0,
                });
                setProductModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
            >
              + تعریف کالا / محصول
            </button>
            <button
              type="button"
              disabled={!permissions.canEditInventory}
              onClick={() => setCsvModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium cursor-pointer"
            >
              ورود گروهی Excel / CSV
            </button>
            <button
              type="button"
              onClick={() => setPriceListOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium cursor-pointer"
            >
              لیست قیمت ۴سطحی
            </button>
            <button
              type="button"
              onClick={() => setReorderOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[12px] font-semibold cursor-pointer"
            >
              سفارش‌گذاری هوشمند ({toPersianDigits(lowStockCount)})
            </button>
            <button
              type="button"
              disabled={!permissions.canEditInventory}
              onClick={() => {
                setStocktakeItemId(items[0]?.id ?? '');
                setStocktakeCounted(String(items[0]?.qtyOnHand ?? 0));
                setStocktakeOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[12px] font-semibold cursor-pointer"
            >
              انبارگردانی فیزیکی
            </button>
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  'billion-hesab-fifo-inventory.csv',
                  ['کد کالا', 'نام کالا', 'دسته‌بندی', 'انبار', 'لات', 'موجودی فیزیکی', 'رزروشده', 'موجودی آزاد', 'کسری رزرو', 'واحد', 'بهای FIFO', 'ارزش کل'],
                  filteredItems.map((i) => {
                    const availability = availabilityByItem[i.id] ?? {
                      onHand: i.qtyOnHand, reserved: 0, available: i.qtyOnHand, overReserved: 0,
                    };
                    return [
                      i.sku,
                      i.name,
                      i.category,
                      i.warehouse,
                      i.lotNumber,
                      availability.onHand,
                      availability.reserved,
                      availability.available,
                      availability.overReserved,
                      i.unit,
                      i.fifoUnitCost,
                      i.totalValue,
                    ];
                  })
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] font-medium cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              خروجی CSV
            </button>
            <button
              type="button"
              disabled={!permissions.canEditInventory}
              onClick={() => {
                setSelectedItemId(items[0]?.id ?? '');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">swap_vert</span>
              ثبت رسید / حواله انبار
            </button>
          </div>
        </div>

        {/* Input Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div className="md:col-span-4 relative">
            <span className="material-symbols-outlined text-[17px] text-light-on-surface-variant absolute top-2 start-2.5">
              search
            </span>
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی کد SKU، بارکد (اسکنر USB)، نام کالا..."
              className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            />
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="فیلتر دسته‌بندی کالا"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'همه' ? 'همه دسته‌ها' : c}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="فیلتر انبار"
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            >
              {warehouses.map((w) => (
                <option key={w} value={w}>
                  {w === 'همه' ? 'همه انبارها' : w}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="مرتب‌سازی موجودی"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'name' | 'qty' | 'value')}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            >
              <option value="value">بیشترین ارزش ریالی</option>
              <option value="qty">بیشترین مقدار موجودی</option>
              <option value="name">نام کالا (الف-ی)</option>
            </select>
          </div>
          <div className="md:col-span-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyLowStock((v) => !v)}
              className={`flex-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                onlyLowStock
                  ? 'bg-light-error-container text-light-on-error-container border-light-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
              }`}
            >
              نقطه سفارش ({toPersianDigits(lowStockCount)})
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="پاک کردن فیلترها"
                className="p-1.5 rounded-lg bg-light-error-container text-light-on-error-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">filter_alt_off</span>
              </button>
            )}
          </div>
        </div>
      </article>

      {/* Inventory Table + Movements */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        <article className="xl:col-span-8 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento overflow-x-auto">
          <table className="w-full text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">کد / لات</th>
                <th className="py-2 px-2">نام کالا</th>
                {colPrefs.warehouse !== false && <th className="py-2 px-2">انبار</th>}
                <th className="py-2 px-2 text-end">موجودی فیزیکی</th>
                <th className="py-2 px-2 text-end">رزروشده</th>
                <th className="py-2 px-2 text-end">قابل فروش</th>
                {colPrefs.fifoUnitCost !== false && <th className="py-2 px-2 text-end">بهای واحد FIFO</th>}
                <th className="py-2 px-2 text-end">ارزش کل</th>
                {colPrefs.status !== false && <th className="py-2 px-2 text-center">وضعیت</th>}
                <th className="py-2 px-2 text-end">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {filteredItems.map((item) => {
                const stockAvailability = availabilityByItem[item.id] ?? { onHand: item.qtyOnHand, reserved: 0, available: item.qtyOnHand, overReserved: 0 };
                const low = stockAvailability.available <= item.reorderPoint;
                return (
                  <tr key={item.id} className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50">
                    <td className="py-2.5 px-2 font-mono text-[11px]" dir="ltr">
                      <div className="font-bold">{item.sku}</div>
                      <div className="text-light-on-surface-variant">{item.lotNumber}</div>
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold">{item.name}</div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {item.category}{item.originCountry ? ` · ${item.originCountry}` : ''}{item.shelfLocation ? ` · قفسه ${item.shelfLocation}` : ''}
                      </div>
                    </td>
                    {colPrefs.warehouse !== false && <td className="py-2.5 px-2 text-[11px]">{item.warehouse}</td>}
                    <td className="py-2.5 px-2 text-end tabular-nums">
                      <div>{toPersianDigits(item.qtyOnHand)} {item.unit}</div>
                      <div className="text-[10.5px] text-light-on-surface-variant">
                        {toPersianDigits(item.cartonCount)} کارتن{item.bobbinCount ? ` · ${toPersianDigits(item.bobbinCount)} بوبین` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums">
                      <span className={stockAvailability.reserved > 0 ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-light-on-surface-variant'}>
                        {toPersianDigits(stockAvailability.reserved)} {item.unit}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-end tabular-nums font-semibold">
                      <span className={stockAvailability.overReserved > 0 ? 'text-light-error dark:text-dark-error' : ''}>
                        {toPersianDigits(stockAvailability.available)} {item.unit}
                      </span>
                      {stockAvailability.overReserved > 0 && (
                        <div className="text-[10px] text-light-error dark:text-dark-error">
                          کسری رزرو: {toPersianDigits(stockAvailability.overReserved)}
                        </div>
                      )}
                    </td>
                    {colPrefs.fifoUnitCost !== false && (
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      {formatMoney(item.fifoUnitCost, currencyUnit, false)}
                    </td>
                    )}
                    <td className="py-2.5 px-2 text-end font-bold tabular-nums sensitive-money">
                      {formatMoney(item.totalValue, currencyUnit)}
                    </td>
                    {colPrefs.status !== false && (
                    <td className="py-2.5 px-2 text-center">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          low
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {low ? 'کمتر از نقطه سفارش' : 'نرمال'}
                      </span>
                    </td>
                    )}
                    <td className="py-2.5 px-2 text-end">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setKardexTarget(item)}
                          title="کاردکس ۴بخشی FIFO"
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[10.5px] font-semibold cursor-pointer"
                        >
                          کاردکس
                        </button>
                        <button
                          type="button"
                          onClick={() => setBarcodeTarget(item)}
                          title="چاپ برچسب بارکد"
                          className="p-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[15px]">qr_code</span>
                        </button>
                        {permissions.canEditInventory && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct(item);
                              setProductModalOpen(true);
                            }}
                            title="ویرایش مشخصات کالا"
                            className="p-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">edit</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <LiveTableTotalsBar
            count={filteredItems.length}
            currencyUnit={currencyUnit}
            metrics={[
              {
                label: 'ارزش کل فیلترشده',
                valueIrr: filteredItems.reduce((s, x) => s + x.totalValue, 0),
                tone: 'success',
              },
              {
                label: 'کمتر از نقطه سفارش',
                rawText: `${toPersianDigits(filteredItems.filter((x) => x.qtyOnHand <= x.reorderPoint).length)} قلم`,
                tone: filteredItems.some((x) => x.qtyOnHand <= x.reorderPoint) ? 'danger' : 'default',
              },
            ]}
          />
        </article>

        {/* Recent Movements Card */}
        <article className="xl:col-span-4 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-2.5">
          <h2 className="font-title text-[14px] font-bold">گردش اخیر کاردکس FIFO</h2>
          <div className="space-y-2">
            {movements.map((mv) => (
              <div
                key={mv.id}
                className="p-2.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px]"
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      mv.type === 'ورود'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {mv.type} کالا
                  </span>
                  <span className="font-mono text-[11px] text-light-on-surface-variant">{mv.date}</span>
                </div>
                <div className="font-semibold">{mv.itemName}</div>
                <div className="flex justify-between text-light-on-surface-variant mt-0.5">
                  <span>تعداد: {toPersianDigits(mv.qty)} · مرجع: {mv.referenceDoc}</span>
                  <span className="sensitive-money font-bold text-light-on-surface dark:text-dark-on-surface">
                    {formatMoney(mv.unitCost, currencyUnit, false)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>

      {/* Stock Movement Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmitMovement}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3"
          >
            <h2 className="font-title text-[15px] font-bold">ثبت رسید یا حواله خروج انبار</h2>
            {formErr && (
              <div className="p-2 rounded bg-light-error-container text-light-on-error-container text-[11px]">
                {formErr}
              </div>
            )}
            <label className="flex flex-col gap-1 text-[12px]">
              <span className="font-semibold">انتخاب کالا</span>
              <select
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.sku} — {it.name} (موجودی: {toPersianDigits(it.qtyOnHand)})
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع حرکت انبار</span>
                <select
                  value={moveType}
                  onChange={(e) => setMoveType(e.target.value as 'ورود' | 'خروج' | 'انتقال')}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="ورود">رسید ورود به انبار</option>
                  <option value="خروج">حواله خروج از انبار</option>
                  <option value="انتقال">حواله انتقال بین انبارها</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">وزن / تعداد واحد اصلی</span>
                <input
                  type="number"
                  min={1}
                  value={moveQty}
                  onChange={(e) => setMoveQty(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px]">
              <label className="flex flex-col gap-1 min-w-0">
                <span className="font-semibold">تعداد کارتن</span>
                <input
                  type="number"
                  min={0}
                  value={moveCartons}
                  onChange={(e) => setMoveCartons(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تعداد بوبین / رول</span>
                <input
                  type="number"
                  min={0}
                  value={moveBobbins}
                  onChange={(e) => setMoveBobbins(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">انبار مقصد</span>
                <select
                  value={targetWarehouse}
                  onChange={(e) => setTargetWarehouse(e.target.value)}
                  className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="انبار گمرک شهید رجایی">گمرک شهید رجایی</option>
                  <option value="انبار مرکزی FIFO">انبار مرکزی FIFO</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">فی تمام‌شده (ریال)</span>
                <input
                  type="number"
                  min={1}
                  value={moveCost}
                  onChange={(e) => setMoveCost(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شماره عطف / سند</span>
                <input
                  type="text"
                  value={moveRef}
                  onChange={(e) => setMoveRef(e.target.value)}
                  placeholder="INV-1404-..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container text-[12px] font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
              >
                ثبت در کاردکس FIFO
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setProductModalOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editingProduct.name?.trim() || !editingProduct.sku?.trim()) return;
              const qty = Math.max(0, Number(editingProduct.qtyOnHand) || 0);
              const cost = Math.max(0, Number(editingProduct.fifoUnitCost) || 0);
              onUpsertItem({
                id: editingProduct.id || `inv-${Date.now()}`,
                sku: editingProduct.sku.trim(),
                barcode: editingProduct.barcode || `626${String(Date.now()).slice(-6)}`,
                name: editingProduct.name.trim(),
                category: editingProduct.category || 'نخ و منسوجات',
                warehouse: editingProduct.warehouse || 'انبار مرکزی FIFO',
                shelfLocation: editingProduct.shelfLocation || 'A-01',
                originCountry: editingProduct.originCountry || 'ایران',
                denier: editingProduct.denier || '',
                netWeightPerCarton: Number(editingProduct.netWeightPerCarton) || 25,
                qtyOnHand: qty,
                reorderPoint: Number(editingProduct.reorderPoint) || 50,
                maxStockLevel: Number(editingProduct.maxStockLevel) || 2000,
                unit: editingProduct.unit || 'کیلوگرم',
                fifoUnitCost: cost,
                purchasePrice: Number(editingProduct.purchasePrice) || cost,
                salePriceWholesale: Number(editingProduct.salePriceWholesale) || Math.round(cost * 1.2),
                salePricePartner: Number(editingProduct.salePricePartner) || Math.round(cost * 1.15),
                salePriceRetail: Number(editingProduct.salePriceRetail) || Math.round(cost * 1.3),
                salePriceVip: Number(editingProduct.salePriceVip) || Math.round(cost * 1.12),
                totalValue: qty * cost,
                lastBatchDate: getTodayShamsi(),
                lotNumber: editingProduct.lotNumber || 'LOT-1404',
                cartonCount: Number(editingProduct.cartonCount) || 0,
                bobbinCount: Number(editingProduct.bobbinCount) || 0,
              });
              setProductModalOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 max-h-[90vh] overflow-y-auto text-[12px]"
          >
            <h2 className="font-title text-[15px] font-bold">
              {editingProduct.id ? `ویرایش مشخصات کالا (${editingProduct.sku})` : 'تعریف کالا / محصول جدید انبار'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span>کد کالا (SKU) *</span>
                <input type="text" required dir="ltr" value={editingProduct.sku ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, sku: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="sm:col-span-2 flex flex-col gap-1">
                <span>نام دقیق کالا *</span>
                <input type="text" required value={editingProduct.name ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, name: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>دسته‌بندی</span>
                <input type="text" value={editingProduct.category ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, category: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>انبار نگهداری</span>
                <input type="text" value={editingProduct.warehouse ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, warehouse: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>قفسه / راهرو (Shelf)</span>
                <input type="text" dir="ltr" value={editingProduct.shelfLocation ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, shelfLocation: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>کشور سازنده (Origin)</span>
                <input type="text" value={editingProduct.originCountry ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, originCountry: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span>نمره / دنیه (Denier)</span>
                <input type="text" dir="ltr" value={editingProduct.denier ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, denier: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>شماره لات (Lot)</span>
                <input type="text" dir="ltr" value={editingProduct.lotNumber ?? ''} onChange={(e) => setEditingProduct((p) => ({ ...p, lotNumber: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="flex flex-col gap-1">
                <span>موجودی فعلی</span>
                <input type="number" min={0} value={editingProduct.qtyOnHand ?? 0} disabled={Boolean(editingProduct.id)} onChange={(e) => setEditingProduct((p) => ({ ...p, qtyOnHand: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono disabled:opacity-60" />
              </label>
              <label className="flex flex-col gap-1">
                <span>نقطه سفارش (Min)</span>
                <input type="number" min={0} value={editingProduct.reorderPoint ?? 50} onChange={(e) => setEditingProduct((p) => ({ ...p, reorderPoint: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>سقف انبار (Max)</span>
                <input type="number" min={0} value={editingProduct.maxStockLevel ?? 2000} onChange={(e) => setEditingProduct((p) => ({ ...p, maxStockLevel: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>بهای FIFO (ریال)</span>
                <input type="number" min={0} value={editingProduct.fifoUnitCost ?? 0} disabled={Boolean(editingProduct.id)} onChange={(e) => setEditingProduct((p) => ({ ...p, fifoUnitCost: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono disabled:opacity-60" />
              </label>
            </div>
            {editingProduct.id && (
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                برای حفظ لایه‌های بهای FIFO، موجودی و بهای واحد کالای ثبت‌شده از این فرم قابل تغییر نیست؛ از «گردش انبار» یا «انبارگردانی فیزیکی» استفاده کنید.
              </p>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="flex flex-col gap-1">
                <span>قیمت عمده</span>
                <input type="number" min={0} value={editingProduct.salePriceWholesale ?? 0} onChange={(e) => setEditingProduct((p) => ({ ...p, salePriceWholesale: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>قیمت همکاری</span>
                <input type="number" min={0} value={editingProduct.salePricePartner ?? 0} onChange={(e) => setEditingProduct((p) => ({ ...p, salePricePartner: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>قیمت خرده</span>
                <input type="number" min={0} value={editingProduct.salePriceRetail ?? 0} onChange={(e) => setEditingProduct((p) => ({ ...p, salePriceRetail: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span>قیمت VIP</span>
                <input type="number" min={0} value={editingProduct.salePriceVip ?? 0} onChange={(e) => setEditingProduct((p) => ({ ...p, salePriceVip: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setProductModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer">ذخیره مشخصات کالا</button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk CSV / Excel Paste Import Modal */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setCsvModalOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">ورود گروهی کالاها از اکسل / CSV</h2>
            <p className="text-[11px] text-light-on-surface-variant">فرمت ستون‌ها: SKU,نام کالا,دسته‌بندی,انبار,موجودی,واحد,بهای FIFO,قیمت عمده,لات,قفسه,کشور,دنیه</p>
            <label className="flex flex-col gap-1.5 rounded-xl border border-dashed border-light-outline-variant p-3">
              <span className="font-semibold">انتخاب فایل Excel یا CSV</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => handleExcelFile(e.target.files?.[0])} className="text-[11px]" />
              {excelFileName && <span className="text-[10px] text-light-on-surface-variant">{excelFileName} · {toPersianDigits(excelRows.length)} ردیف داده</span>}
              {excelReadError && <span className="text-[10px] text-rose-600">{excelReadError}</span>}
            </label>
            {excelHeaders.length > 0 && (
              <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3 space-y-2">
                <div className="font-semibold">نگاشت ستون‌ها</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {excelProductFields.map((field) => (
                    <label key={field.key} className="flex flex-col gap-1 text-[10px]">
                      <span>{field.label}</span>
                      <select value={excelColumnMap[field.key] ?? ''} onChange={(e) => setExcelColumnMap((prev) => ({ ...prev, [field.key]: e.target.value }))} className="min-w-0 px-2 py-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                        <option value="">— انتخاب نشده —</option>
                        {excelHeaders.map((header) => <option key={header} value={header}>{header}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap gap-3 text-[10px]">
                  <span className="text-emerald-700 dark:text-emerald-300">قابل بررسی: {toPersianDigits(excelPreview.parsed.length - excelPreview.duplicates)}</span>
                  <span className="text-amber-700 dark:text-amber-300">تکراری: {toPersianDigits(excelPreview.duplicates)}</span>
                  <span className="text-rose-700 dark:text-rose-300">نامعتبر: {toPersianDigits(excelPreview.invalid)}</span>
                </div>
                <div className="max-h-28 overflow-auto text-[10px]">
                  {excelPreview.parsed.slice(0, 5).map((item) => <div key={item.id} className="py-1 border-b border-light-outline-variant">{item.sku} · {item.name} · {toPersianDigits(item.qtyOnHand)} {item.unit}</div>)}
                </div>
              </div>
            )}
            <details className="text-[10px]">
              <summary className="cursor-pointer">یا داده‌ها را به‌صورت CSV وارد کنید</summary>
              <textarea rows={4} dir="ltr" value={csvPasteText} onChange={(e) => setCsvPasteText(e.target.value)} className="mt-2 w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]" />
            </details>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCsvModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button
                type="button"
                onClick={() => {
                  const source = excelRows.length > 0 ? excelPreview.parsed : parseBulkCsvProducts(csvPasteText);
                  const seen = new Set<string>();
                  const parsed = source.filter((item) => {
                    const sku = item.sku.trim().toLowerCase();
                    if (!sku || items.some((existing) => existing.sku.trim().toLowerCase() === sku) || seen.has(sku)) return false;
                    seen.add(sku);
                    return true;
                  }).map((item, i) => ({ ...item, id: `inv-import-${Date.now()}-${i}` }));
                  if (parsed.length > 0) onBulkImportItems(parsed);
                  setExcelHeaders([]);
                  setExcelRows([]);
                  setExcelFileName('');
                  setExcelColumnMap({});
                  setCsvModalOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
              >
                افزودن {toPersianDigits(excelRows.length > 0 ? excelPreview.parsed.filter((item) => !items.some((existing) => existing.sku.trim().toLowerCase() === item.sku.trim().toLowerCase())).length : parseBulkCsvProducts(csvPasteText).filter((item) => !items.some((existing) => existing.sku.trim().toLowerCase() === item.sku.trim().toLowerCase())).length)} کالا به انبار
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4-Tier Price List & Bulk % Updater */}
      {priceListOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setPriceListOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 max-h-[88vh] overflow-y-auto text-[12px]">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2 gap-2">
              <h2 className="font-title text-[15px] font-bold">Price List Builder · کاتالوگ قیمت ۴ سطحی</h2>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => downloadCsvFile('hesab-price-list.csv', ['SKU','کالا','دسته‌بندی','عمده','همکار','خرده','VIP'], items.map(i => [i.sku,i.name,i.category,i.salePriceWholesale ?? '',i.salePricePartner ?? '',i.salePriceRetail ?? '',i.salePriceVip ?? '']))} className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer">خروجی Excel / CSV</button>
                <button type="button" onClick={() => setPriceListOpen(false)} className="p-1 cursor-pointer"><span className="material-symbols-outlined">close</span></button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
              <span>تغییر گروهی قیمت‌های فروش:</span>
              <select value={priceCat} onChange={(e) => setPriceCat(e.target.value)} className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input type="number" value={priceDeltaPct} onChange={(e) => setPriceDeltaPct(e.target.value)} className="w-20 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
              <span>٪</span>
              <button type="button" onClick={() => onBulkAdjustPrices(Number(priceDeltaPct) || 0, priceCat)} className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer">
                اعمال تعدیل روی سطوح قیمت
              </button>
            </div>
            <table className="w-full text-right border-collapse text-[11.5px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-1.5 px-2">کالا</th>
                  <th className="py-1.5 px-2 text-end">{PRICE_TIER_LABELS.wholesale}</th>
                  <th className="py-1.5 px-2 text-end">{PRICE_TIER_LABELS.partner}</th>
                  <th className="py-1.5 px-2 text-end">{PRICE_TIER_LABELS.retail}</th>
                  <th className="py-1.5 px-2 text-end">{PRICE_TIER_LABELS.vip}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2 px-2 font-semibold">{it.name}</td>
                    <td className="py-2 px-2 text-end font-mono sensitive-money">{formatMoney(it.salePriceWholesale ?? it.fifoUnitCost * 1.2, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end font-mono sensitive-money">{formatMoney(it.salePricePartner ?? it.fifoUnitCost * 1.15, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end font-mono sensitive-money">{formatMoney(it.salePriceRetail ?? it.fifoUnitCost * 1.3, currencyUnit, false)}</td>
                    <td className="py-2 px-2 text-end font-mono sensitive-money">{formatMoney(it.salePriceVip ?? it.fifoUnitCost * 1.12, currencyUnit, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Physical Stocktake Modal */}
      {stocktakeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setStocktakeOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">تعدیل انبارگردانی فیزیکی (Physical Stocktake)</h2>
            <select value={stocktakeItemId} onChange={(e) => {
              const found = items.find((i) => i.id === e.target.value);
              setStocktakeItemId(e.target.value);
              setStocktakeCounted(String(found?.qtyOnHand ?? 0));
            }} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              {items.map((i) => <option key={i.id} value={i.id}>{i.sku} — {i.name} (سیستم: {toPersianDigits(i.qtyOnHand)})</option>)}
            </select>
            <label className="flex flex-col gap-1">
              <span>موجودی واقعی شمارش‌شده در انبار</span>
              <input type="number" min={0} step="any" value={stocktakeCounted} onChange={(e) => setStocktakeCounted(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container p-3">
              <div><span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">موجودی سیستم</span><p className="font-bold font-mono">{toPersianDigits(stocktakeTarget?.qtyOnHand ?? 0)}</p></div>
              <div><span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">موجودی شمارش‌شده</span><p className="font-bold font-mono">{Number.isFinite(stocktakeCountValue) ? toPersianDigits(stocktakeCountValue) : '—'}</p></div>
              <div><span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">مغایرت تعدادی</span><p className={`font-bold font-mono ${stocktakeDiff < 0 ? 'text-rose-600' : stocktakeDiff > 0 ? 'text-emerald-600' : ''}`}>{Number.isFinite(stocktakeCountValue) ? `${stocktakeDiff > 0 ? '+' : ''}${toPersianDigits(stocktakeDiff)}` : '—'}</p></div>
              <div><span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">ارزش برآوردی مغایرت</span><p className="font-bold font-mono sensitive-money">{Number.isFinite(stocktakeCountValue) ? formatMoney(stocktakeEstimatedValue, currencyUnit) : '—'}</p></div>
              <div className="col-span-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                رزرو فعال: {toPersianDigits(stocktakeAvailability?.reserved ?? 0)} · موجودی آزاد: {toPersianDigits(stocktakeAvailability?.available ?? stocktakeTarget?.qtyOnHand ?? 0)}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStocktakeOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button
                type="button"
                disabled={!stocktakeTarget || !Number.isFinite(stocktakeCountValue) || stocktakeCountValue < 0}
                onClick={() => {
                  const target = items.find((i) => i.id === stocktakeItemId);
                  const counted = stocktakeCounted.trim() === '' ? NaN : Number(stocktakeCounted);
                  if (!target || !Number.isFinite(counted) || counted < 0) return;
                  const diff = counted - target.qtyOnHand;
                  if (diff !== 0) {
                    onAddMovement({
                      itemId: target.id,
                      type: diff > 0 ? 'ورود' : 'خروج',
                      qty: Math.abs(diff),
                      unitCost: target.fifoUnitCost,
                      referenceDoc: `STK-${getTodayShamsi()}`,
                      allowReservedReduction: true,
                    });
                  }
                  setStocktakeOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
              >
                ثبت سند کسری / اضافی انبارگردانی
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Barcode Label Modal */}
      {barcodeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setBarcodeTarget(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col items-center gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">برچسب بارکد قفسه انبار</h2>
            <div className="w-full p-4 rounded-xl bg-white text-slate-900 border border-slate-300 text-center space-y-1.5">
              <div className="font-bold text-[13px]">{barcodeTarget.name}</div>
              <div className="text-[11px] text-slate-600">لات: {barcodeTarget.lotNumber} · قفسه: {barcodeTarget.shelfLocation || 'A-01'}</div>
              <svg viewBox="0 0 180 42" className="w-44 h-12 mx-auto" aria-hidden="true">
                {[4, 10, 14, 22, 26, 33, 39, 44, 52, 58, 63, 70, 77, 83, 91, 96, 104, 111, 118, 125, 132, 140, 148, 155, 162, 170].map((x, idx) => (
                  <rect key={x} x={x} y={2} width={idx % 3 === 0 ? 3 : 1.5} height={38} fill="#0f172a" />
                ))}
              </svg>
              <div className="font-mono text-[11px] tracking-widest">{barcodeTarget.barcode || barcodeTarget.sku}</div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => window.print()} className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">چاپ لیبل</button>
              <button type="button" onClick={() => setBarcodeTarget(null)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">بستن</button>
            </div>
          </div>
        </div>
      )}

      {/* 4-Section FIFO Kardex Modal */}
      {kardexTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setKardexTarget(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 text-[12px]">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">کاردکس جامع ۴ بخشی — {kardexTarget.name}</h2>
              <button type="button" onClick={() => setKardexTarget(null)} className="p-1 cursor-pointer"><span className="material-symbols-outlined">close</span></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                <div className="font-bold mb-1">۱. مشخصات فنی و جانمایی</div>
                <div>کد SKU: <span className="font-mono">{kardexTarget.sku}</span> · لات: {kardexTarget.lotNumber}</div>
                <div>انبار: {kardexTarget.warehouse} · قفسه: {kardexTarget.shelfLocation || 'A-01'}</div>
                <div>کشور سازنده: {kardexTarget.originCountry || 'ایران'} · دنیه: {kardexTarget.denier || '-'}</div>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
                <div className="font-bold mb-1">۲. ارزش‌گذاری FIFO و نرخ فروش</div>
                <div>موجودی: <strong>{toPersianDigits(kardexTarget.qtyOnHand)} {kardexTarget.unit}</strong></div>
                <div>بهای واحد FIFO: <strong className="sensitive-money">{formatMoney(kardexTarget.fifoUnitCost, currencyUnit)}</strong></div>
                <div>ارزش کل: <strong className="sensitive-money">{formatMoney(kardexTarget.totalValue, currencyUnit)}</strong></div>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
              <div className="font-bold mb-1">۳. سوابق گردش ورود و خروج این کالا</div>
              {movements.filter((m) => m.sku === kardexTarget.sku).map((m) => (
                <div key={m.id} className="flex justify-between py-1 border-b border-light-outline-variant/60 last:border-none">
                  <span>{m.date} · {m.type} · مرجع {m.referenceDoc}</span>
                  <span>{toPersianDigits(m.qty)} {kardexTarget.unit}</span>
                </div>
              ))}
              {movements.filter((m) => m.sku === kardexTarget.sku).length === 0 && (
                <div className="text-light-on-surface-variant">گردش ثبت‌شده‌ای برای این کالا یافت نشد.</div>
              )}
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container flex justify-between">
              <span>۴. وضعیت کنترل نقطه سفارش: حداقل {toPersianDigits(kardexTarget.reorderPoint)} / سقف {toPersianDigits(kardexTarget.maxStockLevel ?? 2000)}</span>
              <span className="font-bold">{kardexTarget.qtyOnHand <= kardexTarget.reorderPoint ? 'نیازمند سفارش تامین' : 'نرمال'}</span>
            </div>
          </div>
        </div>
      )}
      {reorderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Smart Reorder Dashboard" onClick={() => setReorderOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-5 flex flex-col gap-3 max-h-[88vh] overflow-y-auto text-[12px]">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <div>
                <h2 className="font-title text-[15px] font-bold">Smart Reorder Dashboard · سفارش‌گذاری هوشمند</h2>
                <p className="text-[11px] text-light-on-surface-variant">پیشنهاد مقدار سفارش بر اساس نقطه سفارش و سقف موجودی تعریف‌شده برای هر کالا</p>
              </div>
              <button type="button" onClick={() => setReorderOpen(false)} className="p-1 cursor-pointer"><span className="material-symbols-outlined">close</span></button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container">
              <span className="font-semibold">سیاست پوشش موجودی</span>
              <select value={reorderCoverage} onChange={(e) => setReorderCoverage(Number(e.target.value) as 1.5 | 2 | 3)} className="px-3 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                <option value={1.5}>۱٫۵ برابر نقطه سفارش</option><option value={2}>۲ برابر نقطه سفارش</option><option value={3}>۳ برابر نقطه سفارش</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl p-3 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-light-on-surface-variant">کالاهای نیازمند سفارش</div><div className="text-lg font-bold tabular-nums">{toPersianDigits(lowStockItems.length)}</div></div>
              <div className="rounded-xl p-3 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-light-on-surface-variant">تعداد کل پیشنهادی</div><div className="text-lg font-bold tabular-nums">{toPersianDigits(lowStockItems.reduce((s,i)=>s+getSuggestedReorderQty(i),0))}</div></div>
              <div className="rounded-xl p-3 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-light-on-surface-variant">ارزش برآوردی سفارش</div><div className="text-sm font-bold tabular-nums sensitive-money">{formatMoney(lowStockItems.reduce((s,i)=>s+getSuggestedReorderQty(i)*(i.purchasePrice ?? 0),0),currencyUnit)}</div></div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-light-outline-variant">
              <table className="w-full text-right text-[11px]">
                <thead className="bg-light-surface-container-low dark:bg-dark-surface-container"><tr><th className="p-2">کالا</th><th className="p-2">موجودی</th><th className="p-2">نقطه سفارش</th><th className="p-2">مقدار پیشنهادی</th><th className="p-2">ارزش خرید</th></tr></thead>
                <tbody>
                  {lowStockItems.length === 0 ? <tr><td colSpan={5} className="p-5 text-center text-light-on-surface-variant">در حال حاضر کالایی زیر نقطه سفارش نیست.</td></tr> : lowStockItems.map(i => { const qty=Math.max(0,(i.maxStockLevel ?? i.reorderPoint * 2)-i.qtyOnHand); return <tr key={i.id} className="border-t border-light-outline-variant"><td className="p-2"><div className="font-semibold">{i.name}</div><div className="text-[10px] text-light-on-surface-variant">{i.sku} · {i.warehouse}</div></td><td className="p-2 tabular-nums">{toPersianDigits(i.qtyOnHand)}</td><td className="p-2 tabular-nums">{toPersianDigits(i.reorderPoint)}</td><td className="p-2 tabular-nums font-bold">{toPersianDigits(qty)} {i.unit}</td><td className="p-2 tabular-nums sensitive-money">{formatMoney(qty*(i.purchasePrice ?? 0),currencyUnit)}</td></tr>; })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => downloadCsvFile('hesab-smart-reorder.csv', ['SKU','کالا','موجودی','نقطه سفارش','مقدار پیشنهادی','ارزش خرید'], lowStockItems.map(i=>[i.sku,i.name,i.qtyOnHand,i.reorderPoint,getSuggestedReorderQty(i),getSuggestedReorderQty(i)*(i.purchasePrice ?? 0)]))} className="px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">خروجی پیشنهاد سفارش</button>
              <button type="button" onClick={() => setReorderOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer">بستن</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
