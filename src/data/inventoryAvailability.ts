import type { InventoryItem, InvoiceRecord } from '../types';

export interface InventoryAvailability {
  onHand: number;
  reserved: number;
  available: number;
  overReserved: number;
}

/**
 * Reservations are active sales saved in the temporary reservation queue.
 * A reservation stops affecting availability once the invoice is posted to stock
 * or cancelled. It never mutates physical quantity or FIFO value.
 */
export const buildInventoryAvailability = (
  items: InventoryItem[],
  invoices: InvoiceRecord[]
): Record<string, InventoryAvailability> => {
  const reservedByWarehouseSku = new Map<string, number>();
  for (const invoice of invoices) {
    if (
      invoice.invoiceType !== 'sale' ||
      invoice.isReserved !== true ||
      invoice.stockPosted === true ||
      invoice.status === 'ابطال‌شده'
    ) continue;
    for (const line of invoice.items) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) continue;
      const key = `${invoice.warehouse.trim().toLocaleLowerCase()}::${line.sku.trim().toLocaleLowerCase()}`;
      reservedByWarehouseSku.set(key, (reservedByWarehouseSku.get(key) ?? 0) + line.quantity);
    }
  }

  return Object.fromEntries(items.map((item) => {
    const key = `${item.warehouse.trim().toLocaleLowerCase()}::${item.sku.trim().toLocaleLowerCase()}`;
    const reserved = reservedByWarehouseSku.get(key) ?? 0;
    const onHand = Math.max(0, Number.isFinite(item.qtyOnHand) ? item.qtyOnHand : 0);
    return [item.id, {
      onHand,
      reserved,
      available: Math.max(0, onHand - reserved),
      overReserved: Math.max(0, reserved - onHand),
    }];
  }));
};
