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


/** Validate a sale posting without consuming quantities reserved by other sales. */
export const validateSaleInvoiceAvailability = (
  items: InventoryItem[],
  invoices: InvoiceRecord[],
  invoice: InvoiceRecord
): string | null => {
  if (invoice.invoiceType !== 'sale' || invoice.stockPosted) return null;
  const availability = buildInventoryAvailability(items, invoices);
  const ownReservation = new Map<string, number>();
  if (invoice.isReserved && invoice.status !== 'ابطال‌شده') {
    for (const line of invoice.items) {
      const key = line.sku.trim().toLocaleLowerCase();
      ownReservation.set(key, (ownReservation.get(key) ?? 0) + line.quantity);
    }
  }
  const requested = new Map<string, number>();
  for (const line of invoice.items) {
    const key = line.sku.trim().toLocaleLowerCase();
    requested.set(key, (requested.get(key) ?? 0) + line.quantity);
  }
  for (const [sku, quantity] of requested) {
    const item = items.find((entry) =>
      entry.sku.trim().toLocaleLowerCase() === sku &&
      entry.warehouse.trim().toLocaleLowerCase() === invoice.warehouse.trim().toLocaleLowerCase()
    );
    if (!item) continue; // The FIFO posting planner reports missing stock items.
    const available = availability[item.id]?.available ?? item.qtyOnHand;
    const availableIncludingOwnReservation = available + (ownReservation.get(sku) ?? 0);
    if (quantity > availableIncludingOwnReservation) {
      return `موجودی قابل فروش کالای ${item.name} پس از حفظ رزروهای دیگر کافی نیست؛ قابل فروش: ${availableIncludingOwnReservation} ${item.unit}.`;
    }
  }
  return null;
};
