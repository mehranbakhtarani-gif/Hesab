import type { InventoryItem } from '../types';

/** Accepts YYYY-MM-DD or YYYY/MM/DD and rejects impossible calendar dates. */
export function isValidPurchaseOrderDate(value: string): boolean {
  const normalized = value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632));
  const match = /^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(normalized);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

export type PurchaseOrderStatus =
  | 'پیش‌نویس'
  | 'تأییدشده'
  | 'سفارش‌گذاری‌شده'
  | 'دریافت ناقص'
  | 'دریافت کامل'
  | 'لغوشده';

export interface PurchaseOrderLine {
  inventoryItemId: string;
  sku: string;
  productName: string;
  warehouse: string;
  unit: string;
  quantity: number;
  receivedQuantity: number;
  estimatedUnitCost: number;
  receivedValue: number;
}

export interface PurchaseOrderReceiptRecord {
  id: string;
  inventoryItemId: string;
  quantity: number;
  unitCost: number;
  receivedDate: string;
  referenceDoc: string;
}

export interface PurchaseOrderRecord {
  id: string;
  orderNumber: string;
  supplierPartyId?: string;
  supplierName: string;
  createdAt: string;
  approvedAt?: string;
  orderedAt?: string;
  expectedDeliveryDate?: string;
  status: PurchaseOrderStatus;
  notes: string;
  lines: PurchaseOrderLine[];
  receipts?: PurchaseOrderReceiptRecord[];
  estimatedTotal: number;
}

/** Creates an operational order snapshot. It never posts inventory or a payable. */
export function buildPurchaseOrder(
  inventory: InventoryItem[],
  lines: Array<{ inventoryItemId: string; quantity: number; estimatedUnitCost: number }>,
  input: { id: string; orderNumber: string; supplierName: string; supplierPartyId?: string; createdAt: string; notes?: string },
): PurchaseOrderRecord {
  if (!input.id.trim() || !input.orderNumber.trim() || !input.supplierName.trim()) {
    throw new Error('شناسه، شماره سفارش و تأمین‌کننده الزامی است.');
  }
  if (!Number.isFinite(Date.parse(input.createdAt))) throw new Error('زمان ایجاد سفارش معتبر نیست.');
  if (!lines.length) throw new Error('سفارش باید حداقل یک قلم داشته باشد.');
  const seen = new Set<string>();
  const orderLines = lines.map((line) => {
    if (seen.has(line.inventoryItemId)) throw new Error('هر کالا باید فقط یک‌بار در سفارش درج شود.');
    seen.add(line.inventoryItemId);
    const item = inventory.find((candidate) => candidate.id === line.inventoryItemId);
    if (!item) throw new Error('کالای انتخاب‌شده در انبار وجود ندارد.');
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0 ||
        !Number.isSafeInteger(line.estimatedUnitCost) || line.estimatedUnitCost < 0) {
      throw new Error('مقدار یا بهای برآوردی سفارش معتبر نیست.');
    }
    const estimatedLineTotal = line.quantity * line.estimatedUnitCost;
    if (!Number.isSafeInteger(estimatedLineTotal)) throw new Error('مبلغ ردیف سفارش از محدوده مجاز بیشتر است.');
    return {
      inventoryItemId: item.id,
      sku: item.sku,
      productName: item.name,
      warehouse: item.warehouse,
      unit: item.unit,
      quantity: line.quantity,
      receivedQuantity: 0,
      estimatedUnitCost: line.estimatedUnitCost,
      receivedValue: 0,
    };
  });
  const estimatedTotal = orderLines.reduce((sum, line) => sum + line.quantity * line.estimatedUnitCost, 0);
  if (!Number.isSafeInteger(estimatedTotal)) throw new Error('جمع کل سفارش از محدوده عددی مجاز بیشتر است.');
  return {
    id: input.id.trim(),
    orderNumber: input.orderNumber.trim(),
    supplierName: input.supplierName.trim(),
    ...(input.supplierPartyId?.trim() ? { supplierPartyId: input.supplierPartyId.trim() } : {}),
    createdAt: input.createdAt,
    status: 'پیش‌نویس',
    notes: input.notes?.trim() ?? '',
    lines: orderLines,
    estimatedTotal,
  };
}

export function approvePurchaseOrder(order: PurchaseOrderRecord, approvedAt: string): PurchaseOrderRecord {
  if (order.status !== 'پیش‌نویس') throw new Error('فقط سفارش پیش‌نویس قابل تأیید است.');
  if (!Number.isFinite(Date.parse(approvedAt))) throw new Error('زمان تأیید معتبر نیست.');
  return { ...order, status: 'تأییدشده', approvedAt };
}

export function markPurchaseOrderOrdered(
  order: PurchaseOrderRecord,
  orderedAt: string,
  expectedDeliveryDate?: string,
): PurchaseOrderRecord {
  if (order.status !== 'تأییدشده') throw new Error('فقط سفارش تأییدشده قابل سفارش‌گذاری است.');
  if (!Number.isFinite(Date.parse(orderedAt))) throw new Error('زمان سفارش‌گذاری معتبر نیست.');
  if (expectedDeliveryDate && !isValidPurchaseOrderDate(expectedDeliveryDate)) {
    throw new Error('تاریخ تحویل مورد انتظار معتبر نیست.');
  }
  return {
    ...order,
    status: 'سفارش‌گذاری‌شده',
    orderedAt,
    ...(expectedDeliveryDate ? { expectedDeliveryDate } : {}),
  };
}

/** Receipt updates order quantities only. Inventory/FIFO posting is a separate atomic workflow. */
export function recordPurchaseOrderReceipt(
  order: PurchaseOrderRecord,
  inventoryItemId: string,
  quantity: number,
  actualUnitCost: number,
): PurchaseOrderRecord {
  if (order.status !== 'سفارش‌گذاری‌شده' && order.status !== 'دریافت ناقص') {
    throw new Error('دریافت کالا فقط برای سفارش‌گذاری‌شده امکان‌پذیر است.');
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0 ||
      !Number.isSafeInteger(actualUnitCost) || actualUnitCost < 0) {
    throw new Error('مقدار یا بهای واقعی دریافتی معتبر نیست.');
  }
  const index = order.lines.findIndex((line) => line.inventoryItemId === inventoryItemId);
  if (index < 0) throw new Error('قلم کالا در سفارش یافت نشد.');
  const target = order.lines[index];
  if (target.receivedQuantity + quantity > target.quantity) throw new Error('مقدار دریافتی از مانده سفارش بیشتر است.');
  const receiptValue = quantity * actualUnitCost;
  if (!Number.isSafeInteger(receiptValue) || !Number.isSafeInteger(target.receivedValue + receiptValue)) {
    throw new Error('ارزش دریافت از محدوده عددی مجاز بیشتر است.');
  }
  const lines = order.lines.map((line, lineIndex) => lineIndex === index
    ? { ...line, receivedQuantity: line.receivedQuantity + quantity, receivedValue: line.receivedValue + receiptValue }
    : line);
  const complete = lines.every((line) => line.receivedQuantity === line.quantity);
  return { ...order, lines, status: complete ? 'دریافت کامل' : 'دریافت ناقص' };
}

/** Cancelling an order never reverses or creates an accounting entry. */
export function cancelPurchaseOrder(order: PurchaseOrderRecord): PurchaseOrderRecord {
  if (order.status === 'دریافت کامل' || order.status === 'لغوشده') {
    throw new Error('این سفارش قابل لغو نیست.');
  }
  if (order.lines.some((line) => line.receivedQuantity > 0)) {
    throw new Error('سفارش دارای دریافت ثبت‌شده است؛ ابتدا باید دریافت‌ها تعیین تکلیف شوند.');
  }
  return { ...order, status: 'لغوشده' };
}
