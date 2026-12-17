import type { FifoBatch } from '../types';

export type ReorderCoverage = '1.5x' | '2x' | '3x';

export interface InventoryReorderSuggestion {
  sku: string;
  name: string;
  category: 'raw' | 'finished';
  zone: string;
  availableQty: number;
  targetQty: number;
  recommendedQty: number;
  weightedUnitCost: number;
  estimatedCost: number;
  layerCount: number;
  urgency: 'out_of_stock' | 'reorder';
}

/**
 * Builds deterministic, data-derived replenishment suggestions from FIFO layers.
 * The default Hesab reorder threshold (100 units) is configurable; coverage is
 * an explicit user-selected multiplier, not a sales forecast.
 */
export function buildInventoryReorderSuggestions(
  batches: FifoBatch[],
  coverage: ReorderCoverage = '2x',
  baseReorderPoint = 100,
): InventoryReorderSuggestion[] {
  const multiplier: Record<ReorderCoverage, number> = { '1.5x': 1.5, '2x': 2, '3x': 3 };
  if (!Object.prototype.hasOwnProperty.call(multiplier, coverage)) throw new Error('سیاست پوشش سفارش معتبر نیست.');
  if (!Number.isSafeInteger(baseReorderPoint) || baseReorderPoint <= 0) throw new Error('نقطه سفارش باید عدد صحیح مثبت باشد.');
  const targetQty = Math.ceil(baseReorderPoint * multiplier[coverage]);
  const groups = new Map<string, FifoBatch[]>();

  for (const batch of batches) {
    if (batch.category === 'customs') continue;
    const rows = groups.get(batch.sku) ?? [];
    rows.push(batch);
    groups.set(batch.sku, rows);
  }

  return Array.from(groups.entries()).map(([sku, layers]) => {
    const availableLayers = layers.filter((layer) => layer.qtyRemaining > 0);
    const availableQty = availableLayers.reduce((sum, layer) => sum + layer.qtyRemaining, 0);
    const inventoryValue = availableLayers.reduce((sum, layer) => sum + layer.qtyRemaining * layer.unitCost, 0);
    const recommendedQty = Math.max(0, targetQty - availableQty);
    const urgency: InventoryReorderSuggestion['urgency'] = availableQty <= 0 ? 'out_of_stock' : 'reorder';
    return {
      sku,
      name: layers[0]?.name ?? sku,
      category: layers[0]?.category === 'finished' ? 'finished' as const : 'raw' as const,
      zone: layers[0]?.zone ?? 'انبار مرکزی',
      availableQty,
      targetQty,
      recommendedQty,
      weightedUnitCost: availableQty > 0 ? inventoryValue / availableQty : 0,
      estimatedCost: recommendedQty * (availableQty > 0 ? inventoryValue / availableQty : 0),
      layerCount: layers.length,
      urgency,
    };
  })
    .filter((row) => row.recommendedQty > 0)
    .sort((a, b) => Number(a.urgency !== 'out_of_stock') - Number(b.urgency !== 'out_of_stock') ||
      b.recommendedQty - a.recommendedQty || a.sku.localeCompare(b.sku));
}
