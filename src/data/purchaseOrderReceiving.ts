import type { FifoCostLayer, InventoryItem, WarehouseMovement } from '../types';
import { receiveFifoStock } from './fifoInventory';
import { isValidPurchaseOrderDate, recordPurchaseOrderReceipt, type PurchaseOrderReceiptRecord, type PurchaseOrderRecord } from './purchaseOrders';


export interface PurchaseOrderFifoReceiptPlan {
  ok: true;
  order: PurchaseOrderRecord;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  movement: WarehouseMovement;
  inventoryValueAdded: number;
  receipt: PurchaseOrderReceiptRecord;
}

export type PurchaseOrderFifoReceiptResult =
  | PurchaseOrderFifoReceiptPlan
  | { ok: false; message: string };

/**
 * Creates one atomic in-memory receipt plan for the PO, FIFO layer and warehouse
 * movement. The caller must persist all returned records together; this does not
 * create a supplier payable or a journal entry.
 */
export function buildPurchaseOrderFifoReceiptPlan(input: {
  order: PurchaseOrderRecord;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  receiptId: string;
  inventoryItemId: string;
  quantity: number;
  unitCost: number;
  receivedDate: string;
  referenceDoc: string;
  isFiscalYearLocked: (date: string) => boolean;
}): PurchaseOrderFifoReceiptResult {
  const { order, inventory, fifoLayers, receiptId, inventoryItemId, quantity, unitCost, receivedDate, referenceDoc, isFiscalYearLocked } = input;
  if (!receiptId.trim() || !referenceDoc.trim() ||
      !isValidPurchaseOrderDate(receivedDate)) {
    return { ok: false, message: 'شناسه رسید، شماره مرجع یا تاریخ دریافت معتبر نیست.' };
  }
  if (isFiscalYearLocked(receivedDate)) {
    return { ok: false, message: 'تاریخ رسید در دوره مالی قفل‌شده قرار دارد؛ دریافت کالا متوقف شد.' };
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0 ||
      !Number.isSafeInteger(unitCost) || unitCost < 0 ||
      !Number.isSafeInteger(quantity * unitCost)) {
    return { ok: false, message: 'مقدار یا بهای واقعی رسید معتبر نیست یا از محدوده عددی مجاز بیشتر است.' };
  }
  const receipts = order.receipts ?? [];
  const normalizedReference = referenceDoc.trim().toLocaleLowerCase();
  if (receipts.some((receipt) => receipt.id === receiptId)) {
    return { ok: false, message: 'شناسه این رسید قبلاً در سفارش ثبت شده است.' };
  }
  if (receipts.some((receipt) => receipt.referenceDoc.trim().toLocaleLowerCase() === normalizedReference)) {
    return { ok: false, message: 'این شماره مرجع قبلاً در همین سفارش دریافت شده است؛ برای جلوگیری از ثبت تکراری، رسید متوقف شد.' };
  }
  const line = order.lines.find((candidate) => candidate.inventoryItemId === inventoryItemId);
  if (!line) return { ok: false, message: 'قلم کالا در سفارش خرید پیدا نشد.' };
  const item = inventory.find((candidate) =>
    candidate.id === inventoryItemId &&
    candidate.sku === line.sku &&
    candidate.warehouse === line.warehouse
  );
  if (!item) return { ok: false, message: 'کالای متناظر سفارش در انبار فعلی پیدا نشد.' };

  let nextOrder: PurchaseOrderRecord;
  try {
    nextOrder = recordPurchaseOrderReceipt(order, inventoryItemId, quantity, unitCost);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'ثبت دریافت سفارش ناموفق بود.' };
  }

  const layerId = `po-receipt-${order.id}-${receiptId}`;
  if (fifoLayers.some((layer) => layer.id === layerId)) {
    return { ok: false, message: 'شناسه لایه FIFO این رسید قبلاً ثبت شده است.' };
  }
  const fifo = receiveFifoStock(item, {
    layerId,
    lotNumber: `PO-${order.orderNumber}-${receiptId}`,
    receivedDate,
    referenceDoc,
    quantity,
    unitCost,
  });
  if (!fifo.ok) return fifo;

  const sharedFifoLayer: FifoCostLayer = {
    id: layerId,
    sku: item.sku,
    productName: item.name,
    warehouse: item.warehouse,
    date: receivedDate,
    lotNumber: `PO-${order.orderNumber}-${receiptId}`,
    initialQty: quantity,
    remainingQty: quantity,
    unitCost,
    sourceDoc: referenceDoc,
  };
  const receipt: PurchaseOrderReceiptRecord = {
    id: receiptId,
    inventoryItemId,
    quantity,
    unitCost,
    receivedDate,
    referenceDoc,
  };
  nextOrder = {
    ...nextOrder,
    receipts: [...receipts, receipt],
  };
  const movement: WarehouseMovement = {
    id: `m-po-${order.id}-${receiptId}`,
    date: receivedDate,
    type: 'ورود',
    sku: item.sku,
    itemName: item.name,
    qty: quantity,
    unitCost,
    referenceDoc,
    warehouse: item.warehouse,
  };
  return {
    ok: true,
    order: nextOrder,
    inventory: inventory.map((candidate) => candidate.id === item.id ? fifo.item : candidate),
    fifoLayers: [...fifoLayers, sharedFifoLayer],
    movement,
    inventoryValueAdded: fifo.totalCost,
    receipt,
  };
}
