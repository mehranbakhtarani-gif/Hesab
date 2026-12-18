import type { InventoryItem } from '../types';
import type { PurchaseOrderRecord } from './purchaseOrders';

export interface OperationalOverviewMetrics {
  openOrderCount: number;
  unreceivedQuantity: number;
  unreceivedEstimatedValue: number;
  reorderSkuCount: number;
}

export function computeOperationalOverview(
  purchaseOrders: PurchaseOrderRecord[],
  inventory: InventoryItem[],
): OperationalOverviewMetrics {
  const openOrders = purchaseOrders.filter(
    (order) => order.status !== 'دریافت کامل' && order.status !== 'لغوشده',
  );
  let unreceivedQuantity = 0;
  let unreceivedEstimatedValue = 0;
  for (const order of openOrders) {
    for (const line of order.lines) {
      const remaining = Math.max(0, line.quantity - line.receivedQuantity);
      unreceivedQuantity += remaining;
      unreceivedEstimatedValue += remaining * Math.max(0, line.estimatedUnitCost);
    }
  }
  const reorderSkuCount = inventory.filter(
    (item) => item.reorderPoint > 0 && item.qtyOnHand <= item.reorderPoint,
  ).length;
  return { openOrderCount: openOrders.length, unreceivedQuantity, unreceivedEstimatedValue, reorderSkuCount };
}
