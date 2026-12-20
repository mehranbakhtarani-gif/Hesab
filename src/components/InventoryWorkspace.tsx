import React, { useMemo, useRef, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  matchesSearchQuery,
  toPersianDigits,
} from '../data/accountingData';
import { PRICE_TIER_LABELS, parseBulkCsvProducts } from '../data/enterpriseEngines';
import { computeInventoryReorderForecast } from '../data/inventoryReorderForecast';
import { downloadCsvFile, parseSpreadsheetOrCsvRows } from '../data/exportUtils';
import { loadStored, saveStored, STORAGE_KEYS } from '../data/storage';
import { useHardwareBarcodeScanner } from '../hooks/useAccountingShortcuts';
import { ColumnPreferenceMap, CurrencyUnit, FifoCostLayer, InventoryItem, InvoiceRecord, RbacPermissions, WarehouseMovement } from '../types';
import { LiveTableTotalsBar, TableColumnCustomizer } from './ParityOverlays';
import { MoreActionsMenu } from './MoreActionsMenu';
import { SmartReorderPanel } from './SmartReorderPanel';

interface InventoryWorkspaceProps {
  items: InventoryItem[];
  movements: WarehouseMovement[];
  invoices: InvoiceRecord[];
  fifoLayers?: FifoCostLayer[];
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
    source?: 'movement' | 'stocktake';
  }) => Promise<boolean>;
  onUpsertItem: (item: InventoryItem) => Promise<boolean>;
  onBulkImportItems: (items: InventoryItem[]) => Promise<boolean>;
  onBulkAdjustPrices: (pctDelta: number, category: string) => void;
}

export const InventoryWorkspace: React.FC<InventoryWorkspaceProps> = ({
  items,
  movements,
  invoices,
  fifoLayers = [],
  currencyUnit,
  permissions,
  onAddMovement,
  onUpsertItem,
  onBulkImportItems,
  onBulkAdjustPrices,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('همه');
  const [warehouseFilter, setWarehouseFilter] = useState('همه');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'qty' | 'value'>('value');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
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

  // Price List & Bulk % Updater Modal
  const [priceListOpen, setPriceListOpen] = useState(false);
  const [priceDeltaPct, setPriceDeltaPct] = useState('10');
  const [priceCat, setPriceCat] = useState('همه');

  // Stocktake & Barcode & 4-Section Kardex Modals
  const [stocktakeOpen, setStocktakeOpen] = useState(false);
  const [stocktakeItemId, setStocktakeItemId] = useState(items[0]?.id ?? '');
  const [stocktakeCounted, setStocktakeCounted] = useState('');
  const [barcodeTarget, setBarcodeTarget] = useState<InventoryItem | null>(null);
  const [kardexTarget, setKardexTarget] = useState<InventoryItem | null>(null);
  const [inspectedItemId, setInspectedItemId] = useState<string | null>(null);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineReorder, setInlineReorder] = useState('');
  const [inlinePrice, setInlinePrice] = useState('');
  const csvFileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [colPrefs, setColPrefs] = useState<Record<string, boolean>>(() => {
    const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
    return all.inventory ?? { warehouse: true, fifoUnitCost: true, status: true };
  });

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

  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      if (categoryFilter !== 'همه' && item.category !== categoryFilter) return false;
      if (warehouseFilter !== 'همه' && item.warehouse !== warehouseFilter) return false;
      if (onlyLowStock && item.qtyOnHand > item.reorderPoint) return false;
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
  }, [items, categoryFilter, warehouseFilter, onlyLowStock, search, sortBy]);

  const totalInventoryValue = filteredItems.reduce((s, i) => s + i.totalValue, 0);
  const lowStockCount = items.filter((i) => i.qtyOnHand <= i.reorderPoint).length;
  const reorderForecast = useMemo(() => computeInventoryReorderForecast(items, invoices), [items, invoices]);
  const criticalReorderCount = Object.values(reorderForecast).filter((row) => row.urgency === 'critical').length;
  const suggestedReorderTotal = Object.values(reorderForecast).reduce((sum, row) => sum + row.suggestedReorderQuantity, 0);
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

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(moveQty);
    const cost = Number(moveCost);
    const item = items.find((i) => i.id === selectedItemId);
    if (!item || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost <= 0) {
      setFormErr('کالا، تعداد مثبت و بهای تمام‌شده معتبر را وارد کنید.');
      return;
    }
    if (moveType === 'خروج' && qty > item.qtyOnHand) {
      setFormErr('موجودی انبار برای خروج این مقدار کافی نیست.');
      return;
    }
    const committed = await onAddMovement({
      itemId: item.id,
      type: moveType,
      qty,
      cartons: Number(moveCartons) || 0,
      bobbins: Number(moveBobbins) || 0,
      targetWarehouse: moveType === 'انتقال' ? targetWarehouse : undefined,
      unitCost: cost,
      referenceDoc: moveRef.trim() || `WH-${getTodayShamsi()}`,
    });
    if (!committed) return;
    setModalOpen(false);
    setFormErr('');
    setMoveRef('');
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Header & Filters */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold">مدیریت انبار مرکزی و بهای تمام‌شده FIFO</h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              ارزش موجودی فیلترشده:{' '}
              <span className="font-bold sensitive-money">{formatMoney(totalInventoryValue, currencyUnit)}</span> ·{' '}
              {toPersianDigits(lowStockCount)} قلم کالا در آستانه نقطه سفارش · {toPersianDigits(criticalReorderCount)} قلم بحرانی · پیشنهاد خرید: {toPersianDigits(suggestedReorderTotal)}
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
            <MoreActionsMenu
              label="ابزارها"
              ariaLabel="ابزارها و عملیات انبار"
              items={[
                {
                  id: 'new-product',
                  label: 'تعریف کالا / محصول جدید',
                  icon: 'add_box',
                  tone: 'success',
                  disabled: !permissions.canEditInventory,
                  onClick: () => {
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
                  },
                },
                {
                  id: 'stocktake',
                  label: 'انبارگردانی فیزیکی',
                  icon: 'fact_check',
                  tone: 'primary',
                  disabled: !permissions.canEditInventory,
                  onClick: () => {
                    setStocktakeItemId(items[0]?.id ?? '');
                    setStocktakeCounted(String(items[0]?.qtyOnHand ?? 0));
                    setStocktakeOpen(true);
                  },
                },
                {
                  id: 'pricelist',
                  label: 'لیست قیمت ۴سطحی',
                  icon: 'sell',
                  onClick: () => setPriceListOpen(true),
                },
                {
                  id: 'import-csv',
                  label: 'ورود گروهی Excel / CSV',
                  icon: 'upload_file',
                  disabled: !permissions.canEditInventory,
                  onClick: () => setCsvModalOpen(true),
                },
                {
                  id: 'export-csv',
                  label: 'خروجی CSV موجودی',
                  icon: 'download',
                  onClick: () =>
                    downloadCsvFile(
                      'billion-hesab-fifo-inventory.csv',
                      ['کد کالا', 'نام کالا', 'دسته‌بندی', 'انبار', 'لات', 'موجودی', 'واحد', 'بهای FIFO', 'ارزش کل'],
                      filteredItems.map((i) => [
                        i.sku,
                        i.name,
                        i.category,
                        i.warehouse,
                        i.lotNumber,
                        i.qtyOnHand,
                        i.unit,
                        i.fifoUnitCost,
                        i.totalValue,
                      ])
                    ),
                },
              ]}
            />
            <button
              type="button"
              disabled={!permissions.canEditInventory}
              onClick={() => {
                setSelectedItemId(items[0]?.id ?? '');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 md:py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px]">swap_vert</span>
              ثبت رسید / حواله
            </button>
          </div>
        </div>

        <SmartReorderPanel items={items} invoices={invoices} currencyUnit={currencyUnit} />

        {/* Mobile Sticky Search & Filter Bar */}
        <div className="sm:hidden sticky top-[62px] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/92 dark:bg-dark-surface-container-low/92 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
          <div className="relative flex-1 min-w-0">
            <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="جستجوی سریع کالا"
              placeholder="جستجوی SKU، بارکد یا نام کالا..."
              className="w-full h-9 ps-8 pe-2.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[12px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-lg text-[11.5px] font-semibold border shrink-0 cursor-pointer ${
              hasFilters
                ? 'bg-light-primary/10 border-light-primary/40 text-light-primary dark:text-dark-primary'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">tune</span>
            <span>فیلتر</span>
          </button>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              aria-label="پاک‌سازی فیلترها"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-primary bg-light-primary/10 shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
            </button>
          )}
        </div>

        {/* Input Filters */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant`}>
          <div className="sm:col-span-2 lg:col-span-4 relative min-w-0">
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
          <div className="lg:col-span-2">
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
          <div className="lg:col-span-2">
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
          <div className="lg:col-span-2">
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
          <div className="lg:col-span-2 flex items-center gap-1.5">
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
        <article className="xl:col-span-8 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-lowest/75 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento min-w-0">
          {filteredItems.length === 0 ? (
            <div className="py-10 px-4 text-center flex flex-col items-center gap-2.5 border border-dashed border-light-outline-variant dark:border-dark-outline-variant rounded-2xl">
              <span className="material-symbols-outlined text-[34px] text-light-on-surface-variant/60" aria-hidden="true">
                inventory_2
              </span>
              <p className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
                کالایی با فیلتر فعلی پیدا نشد
              </p>
              <p className="text-[11.5px] text-light-on-surface-variant">
                عبارت جستجو، انبار یا فیلتر نقطه سفارش را تغییر دهید.
              </p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3.5 py-2 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
                >
                  پاک کردن فیلترها
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Compact Mobile Card View */}
              <div className="md:hidden space-y-2.5">
                {filteredItems.map((item) => {
                  const low = item.qtyOnHand <= item.reorderPoint;
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 text-[12px]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] font-mono text-light-on-surface-variant" dir="ltr">
                            {item.sku} · {item.lotNumber}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                            low
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {low ? 'کمبود' : 'نرمال'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <div>
                          <div className="text-[10.5px] text-light-on-surface-variant">موجودی</div>
                          <div className="font-bold tabular-nums">{toPersianDigits(item.qtyOnHand)} {item.unit}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[10.5px] text-light-on-surface-variant">ارزش کل</div>
                          <div className="font-bold tabular-nums sensitive-money">{formatMoney(item.totalValue, currencyUnit)}</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setInspectedItemId(item.id)}
                          className="flex-1 min-w-[92px] py-2 px-2 rounded-lg bg-light-tertiary/12 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          لایه‌های FIFO
                        </button>
                        <button
                          type="button"
                          onClick={() => setKardexTarget(item)}
                          className="flex-1 min-w-[74px] py-2 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          کاردکس
                        </button>
                        <button
                          type="button"
                          onClick={() => setBarcodeTarget(item)}
                          aria-label="چاپ برچسب بارکد"
                          className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer shrink-0"
                        >
                          <span className="material-symbols-outlined text-[16px]">qr_code</span>
                        </button>
                        {permissions.canEditInventory && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct(item);
                              setProductModalOpen(true);
                            }}
                            aria-label="ویرایش مشخصات کالا"
                            className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer shrink-0"
                          >
                            <span className="material-symbols-outlined text-[16px]">edit</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Data Table */}
              <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[700px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">کد / لات</th>
                    <th className="py-2 px-2">نام کالا</th>
                    {colPrefs.warehouse !== false && <th className="py-2 px-2">انبار</th>}
                    <th className="py-2 px-2 text-end">موجودی</th>
                    {colPrefs.fifoUnitCost !== false && <th className="py-2 px-2 text-end">بهای واحد FIFO</th>}
                    <th className="py-2 px-2 text-end">ارزش کل</th>
                    {colPrefs.status !== false && <th className="py-2 px-2 text-center">وضعیت</th>}
                    <th className="py-2 px-2 text-end">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {filteredItems.map((item) => {
                    const low = item.qtyOnHand <= item.reorderPoint;
                    return (
                      <React.Fragment key={item.id}>
                      <tr className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50">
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
                              onClick={() => setInspectedItemId(item.id)}
                              title="مشاهده لایه‌های قیمت FIFO"
                              className="px-2 py-1 rounded bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              لایه‌های FIFO
                            </button>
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
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (inlineEditId === item.id) {
                                      setInlineEditId(null);
                                    } else {
                                      setInlineEditId(item.id);
                                      setInlineReorder(String(item.reorderPoint));
                                      setInlinePrice(String(item.salePriceWholesale ?? Math.round(item.fifoUnitCost * 1.2)));
                                    }
                                  }}
                                  title="ویرایش سریع قیمت و نقطه سفارش"
                                  className="p-1 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-[15px]">bolt</span>
                                </button>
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
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      {inlineEditId === item.id && (
                        <tr className="bg-amber-500/5 dark:bg-amber-500/10">
                          <td colSpan={8} className="px-3 py-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold">ویرایش سریع «{item.name}»:</span>
                                <label className="inline-flex items-center gap-1">
                                  <span>نقطه سفارش:</span>
                                  <input
                                    type="number"
                                    min={0}
                                    dir="ltr"
                                    value={inlineReorder}
                                    onChange={(e) => setInlineReorder(e.target.value)}
                                    className="w-20 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                                  />
                                </label>
                                <label className="inline-flex items-center gap-1">
                                  <span>قیمت عمده (ریال):</span>
                                  <input
                                    type="number"
                                    min={0}
                                    dir="ltr"
                                    value={inlinePrice}
                                    onChange={(e) => setInlinePrice(e.target.value)}
                                    className="w-28 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                                  />
                                </label>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInlineEditId(null)}
                                  className="px-2.5 py-1 rounded bg-light-surface-container dark:bg-dark-surface-container cursor-pointer"
                                >
                                  انصراف
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const committed = await onUpsertItem({
                                      ...item,
                                      reorderPoint: Math.max(0, Number(inlineReorder) || 0),
                                      salePriceWholesale: Math.max(0, Number(inlinePrice) || 0),
                                    });
                                    if (committed) setInlineEditId(null);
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
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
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
            className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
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
              <label className="flex flex-col gap-1">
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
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
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingProduct.name?.trim() || !editingProduct.sku?.trim()) return;
              const qty = Math.max(0, Number(editingProduct.qtyOnHand) || 0);
              const cost = Math.max(0, Number(editingProduct.fifoUnitCost) || 0);
              const committed = await onUpsertItem({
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
              if (committed) setProductModalOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <label className="flex flex-col gap-1">
                <span>موجودی فعلی</span>
                <input type="number" min={0} value={editingProduct.qtyOnHand ?? 0} onChange={(e) => setEditingProduct((p) => ({ ...p, qtyOnHand: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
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
                <input type="number" min={0} value={editingProduct.fifoUnitCost ?? 0} onChange={(e) => setEditingProduct((p) => ({ ...p, fifoUnitCost: Number(e.target.value) }))} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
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

      {/* Bulk CSV / Excel Import Modal */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setCsvModalOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-title text-[15px] font-bold">ورود گروهی کالاها از اکسل / CSV</h2>
              <div>
                <input
                  ref={csvFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const rows = await parseSpreadsheetOrCsvRows(file);
                      if (rows.length > 0) {
                        setCsvPasteText(rows.map((r) => r.join(',')).join('\n'));
                      }
                    } catch {
                      // ignore malformed file silently
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => csvFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary/15 text-light-tertiary dark:text-dark-tertiary text-[11px] font-bold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">upload_file</span>
                  بارگذاری فایل Excel/CSV
                </button>
              </div>
            </div>
            <p className="text-[11px] text-light-on-surface-variant">فرمت ستون‌ها: SKU,نام کالا,دسته‌بندی,انبار,موجودی,واحد,بهای FIFO,قیمت عمده,لات,قفسه,کشور,دنیه</p>
            <textarea rows={5} dir="ltr" value={csvPasteText} onChange={(e) => setCsvPasteText(e.target.value)} className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCsvModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button
                type="button"
                onClick={async () => {
                  const parsed = parseBulkCsvProducts(csvPasteText).map((it, i) => ({ ...it, id: `inv-csv-${Date.now()}-${i}` }));
                  if (parsed.length === 0) return;
                  const committed = await onBulkImportItems(parsed);
                  if (committed) setCsvModalOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
              >
                افزودن {toPersianDigits(parseBulkCsvProducts(csvPasteText).length)} کالا به انبار
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FIFO Cost Layers Slide-Over Drawer */}
      {inspectedItemId && (() => {
        const target = items.find((x) => x.id === inspectedItemId);
        if (!target) return null;
        const skuLayers = fifoLayers.filter((l) => l.sku === target.sku);
        const activeLayers = skuLayers.filter((l) => l.remainingQty > 0);
        const itemMoves = movements.filter((m) => m.sku === target.sku).slice(0, 6);
        return (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm no-print"
            role="dialog"
            aria-modal="true"
            onClick={() => setInspectedItemId(null)}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-s border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 overflow-y-auto flex flex-col gap-3.5 text-[12px]"
            >
              <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
                <div>
                  <h2 className="font-title text-[15px] font-bold">{target.name}</h2>
                  <div className="text-[11px] font-mono text-light-on-surface-variant">{target.sku} · {target.warehouse}</div>
                </div>
                <button type="button" onClick={() => setInspectedItemId(null)} aria-label="بستن پنل لایه‌های FIFO" className="p-1 cursor-pointer">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="text-[10.5px] text-light-on-surface-variant">موجودی فعلی</div>
                  <div className="font-bold text-[14px] tabular-nums">{toPersianDigits(target.qtyOnHand)} {target.unit}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="text-[10.5px] text-light-on-surface-variant">ارزش موجودی FIFO</div>
                  <div className="font-bold text-[14px] sensitive-money tabular-nums">{formatMoney(target.totalValue, currencyUnit)}</div>
                </div>
              </div>
              <div className="space-y-2">
                <div className="font-bold text-[12.5px]">لایه‌های فعال بهای تمام‌شده ({toPersianDigits(activeLayers.length)})</div>
                {activeLayers.length === 0 ? (
                  <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] text-light-on-surface-variant">
                    لایه بازی ثبت نشده است.
                  </div>
                ) : (
                  activeLayers.map((l) => (
                    <div key={l.id} className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2 text-[11px]">
                      <div>
                        <div className="font-bold font-mono">{l.lotNumber} · {l.date}</div>
                        <div className="text-light-on-surface-variant">مرجع: {l.sourceDoc}</div>
                      </div>
                      <div className="text-end tabular-nums">
                        <div className="font-bold sensitive-money">{formatMoney(l.unitCost, currencyUnit)}</div>
                        <div className="text-light-on-surface-variant">مانده: {toPersianDigits(l.remainingQty)} از {toPersianDigits(l.initialQty)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="space-y-1.5">
                <div className="font-bold text-[12.5px]">آخرین گردش‌های کاردکس</div>
                {itemMoves.map((m) => (
                  <div key={m.id} className="p-2 rounded-lg bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 flex justify-between items-center text-[11px]">
                    <span>{m.type} · {m.date} · {m.referenceDoc}</span>
                    <span className="font-bold tabular-nums sensitive-money">{toPersianDigits(m.qty)} {target.unit}</span>
                  </div>
                ))}
              </div>
            </aside>
          </div>
        );
      })()}

      {/* 4-Tier Price List & Bulk % Updater */}
      {priceListOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setPriceListOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h2 className="font-title text-[15px] font-bold">کاتالوگ قیمت ۴ سطحی و تعدیل گروهی درصدی</h2>
              <button type="button" onClick={() => setPriceListOpen(false)} className="p-1 cursor-pointer"><span className="material-symbols-outlined">close</span></button>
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
            <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-right border-collapse text-[11.5px]">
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
        </div>
      )}

      {/* Physical Stocktake Modal */}
      {stocktakeOpen && (() => {
        const target = items.find((i) => i.id === stocktakeItemId);
        const counted = Math.max(0, Number(stocktakeCounted) || 0);
        const diff = target ? counted - target.qtyOnHand : 0;
        const estVarianceIrr = target ? Math.abs(diff) * (target.fifoUnitCost || 0) : 0;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setStocktakeOpen(false)}>
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
              <h2 className="font-title text-[15px] font-bold">تعدیل انبارگردانی فیزیکی (FIFO و صدور سند خودکار)</h2>
              <select value={stocktakeItemId} onChange={(e) => {
                const found = items.find((i) => i.id === e.target.value);
                setStocktakeItemId(e.target.value);
                setStocktakeCounted(String(found?.qtyOnHand ?? 0));
              }} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                {items.map((i) => <option key={i.id} value={i.id}>{i.sku} — {i.name} (سیستم: {toPersianDigits(i.qtyOnHand)})</option>)}
              </select>
              <label className="flex flex-col gap-1">
                <span>موجودی واقعی شمارش‌شده در انبار</span>
                <input type="number" min={0} value={stocktakeCounted} onChange={(e) => setStocktakeCounted(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              {target && (
                <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span>اختلاف تعدادی انبار:</span>
                    <strong className={`tabular-nums ${diff > 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : ''}`}>
                      {diff > 0 ? `+${toPersianDigits(diff)} (اضافی)` : diff < 0 ? `-${toPersianDigits(Math.abs(diff))} (کسری)` : 'بدون مغایرت'} {target.unit}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>ارزش ریالی تعدیل (FIFO):</span>
                    <strong className="tabular-nums sensitive-money">{formatMoney(estVarianceIrr, currencyUnit)}</strong>
                  </div>
                  {diff !== 0 && (
                    <div className="text-[10.5px] text-light-on-surface-variant pt-1 border-t border-light-outline-variant/60">
                      {diff > 0
                        ? 'سند اتوماتیک بدهکار ۱۰۵۰۱ (موجودی کالا) و بستانکار ۶۰۲۰۹ (اضافات انبار) صادر می‌شود.'
                        : 'سند اتوماتیک بدهکار ۷۰۲۰۴ (کسری و ضایعات انبار) و بستانکار ۱۰۵۰۱ (خروج FIFO) صادر می‌شود.'}
                    </div>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setStocktakeOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
                <button
                  type="button"
                  disabled={diff === 0}
                  onClick={async () => {
                    if (!target || diff === 0) return;
                    const committed = await onAddMovement({
                      itemId: target.id,
                      type: diff > 0 ? 'ورود' : 'خروج',
                      qty: Math.abs(diff),
                      unitCost: target.fifoUnitCost,
                      referenceDoc: `STK-${getTodayShamsi()}`,
                      source: 'stocktake',
                    });
                    if (committed) setStocktakeOpen(false);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
                >
                  ثبت سند کسری / اضافی انبارگردانی
                </button>
              </div>
            </div>
          </div>
        );
      })()}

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
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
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
                <div key={m.id} className="flex flex-wrap justify-between gap-1 py-1 border-b border-light-outline-variant/60 last:border-none">
                  <span>{m.date} · {m.type} · مرجع {m.referenceDoc}</span>
                  <span>{toPersianDigits(m.qty)} {kardexTarget.unit}</span>
                </div>
              ))}
              {movements.filter((m) => m.sku === kardexTarget.sku).length === 0 && (
                <div className="text-light-on-surface-variant">گردش ثبت‌شده‌ای برای این کالا یافت نشد.</div>
              )}
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap justify-between gap-1">
              <span>۴. وضعیت کنترل نقطه سفارش: حداقل {toPersianDigits(kardexTarget.reorderPoint)} / سقف {toPersianDigits(kardexTarget.maxStockLevel ?? 2000)}</span>
              <span className="font-bold">{kardexTarget.qtyOnHand <= kardexTarget.reorderPoint ? 'نیازمند سفارش تامین' : 'نرمال'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
