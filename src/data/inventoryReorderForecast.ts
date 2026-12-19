import type { InventoryItem, InvoiceRecord } from '../types';

export type InventoryReorderUrgency = 'out_of_stock' | 'critical' | 'reorder' | 'watchlist' | 'healthy';

export interface InventoryReorderForecast {
  itemId: string;
  netSoldQuantity: number;
  averageDailyDemand: number;
  daysUntilStockout: number | null;
  suggestedReorderQuantity: number;
  urgency: InventoryReorderUrgency;
  slowMoving: boolean;
}

/**
 * Billion-compatible deterministic reorder forecast.
 * The source model estimates daily demand as net posted sales / 60 days and
 * targets the greater of 2.2x reorder point or 45 days of demand.
 * This intentionally preserves that source policy rather than inventing a
 * supplier lead time or safety-stock parameter.
 */
export function computeInventoryReorderForecast(
  items: InventoryItem[],
  invoices: InvoiceRecord[],
): Record<string, InventoryReorderForecast> {
  const netSales = new Map<string, number>();
  for (const invoice of invoices) {
    if (
      (invoice.invoiceType !== 'sale' && invoice.invoiceType !== 'sale_return') ||
      invoice.status === 'ابطال‌شده' ||
      invoice.stockPosted !== true
    ) continue;
    const sign = invoice.invoiceType === 'sale_return' ? -1 : 1;
    for (const line of invoice.items) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) continue;
      const key = `${invoice.warehouse.trim().toLocaleLowerCase()}::${line.sku.trim().toLocaleLowerCase()}`;
      netSales.set(key, Math.max(0, (netSales.get(key) ?? 0) + sign * line.quantity));
    }
  }

  return Object.fromEntries(items.map((item) => {
    const key = `${item.warehouse.trim().toLocaleLowerCase()}::${item.sku.trim().toLocaleLowerCase()}`;
    const netSoldQuantity = Math.round((netSales.get(key) ?? 0) * 100) / 100;
    const averageDailyDemand = netSoldQuantity / 60;
    const stock = Math.max(0, Number.isFinite(item.qtyOnHand) ? item.qtyOnHand : 0);
    const reorderPoint = Math.max(0, Number.isFinite(item.reorderPoint) ? item.reorderPoint : 0);
    const daysUntilStockout = averageDailyDemand > 0
      ? Math.max(0, Math.round(stock / averageDailyDemand))
      : null;
    const targetBuffer = Math.max(reorderPoint * 2.2, Math.round(averageDailyDemand * 45));
    const suggestedReorderQuantity = stock <= reorderPoint ||
      (daysUntilStockout !== null && daysUntilStockout <= 14)
      ? Math.max(0, Math.round(targetBuffer - stock))
      : 0;

    const slowMoving = netSoldQuantity === 0 && stock > reorderPoint * 3;

    let urgency: InventoryReorderUrgency = 'healthy';
    if (stock <= 0 || (daysUntilStockout !== null && daysUntilStockout <= 7)) urgency = 'critical';
    else if (stock <= reorderPoint || (daysUntilStockout !== null && daysUntilStockout <= 20)) urgency = 'reorder';
    else if (stock <= reorderPoint * 1.25 || (daysUntilStockout !== null && daysUntilStockout <= 30)) urgency = 'watchlist';

    return [item.id, {
      itemId: item.id,
      netSoldQuantity,
      averageDailyDemand,
      daysUntilStockout,
      suggestedReorderQuantity,
      urgency,
      slowMoving,
    }];
  }));
}
