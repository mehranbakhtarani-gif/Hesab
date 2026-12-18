import { InventoryCostLayer, InventoryItem } from '../types';

export interface FifoConsumption {
  layerId: string;
  lotNumber: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export type FifoResult =
  | { ok: true; item: InventoryItem; totalCost: number; consumed: FifoConsumption[] }
  | { ok: false; message: string };

const isValidLayer = (layer: InventoryCostLayer): boolean =>
  !!layer.id &&
  Number.isFinite(layer.qtyReceived) &&
  Number.isFinite(layer.qtyRemaining) &&
  Number.isFinite(layer.unitCost) &&
  layer.qtyReceived >= 0 &&
  layer.qtyRemaining >= 0 &&
  layer.qtyRemaining <= layer.qtyReceived &&
  layer.unitCost >= 0 &&
  !!layer.receivedDate;

const sortLayers = (layers: InventoryCostLayer[]): InventoryCostLayer[] =>
  [...layers].sort((a, b) =>
    a.receivedDate.localeCompare(b.receivedDate) || a.id.localeCompare(b.id)
  );

/** Convert legacy on-hand stock into one explicit opening FIFO layer. */
export const getFifoLayers = (item: InventoryItem): InventoryCostLayer[] => {
  if (item.fifoLayers) return sortLayers(item.fifoLayers);
  if (item.qtyOnHand <= 0) return [];
  return [{
    id: `opening-${item.id}`,
    lotNumber: item.lotNumber || 'OPENING',
    receivedDate: item.lastBatchDate || '0000/00/00',
    referenceDoc: 'موجودی افتتاحیه',
    qtyReceived: item.qtyOnHand,
    qtyRemaining: item.qtyOnHand,
    unitCost: item.fifoUnitCost,
  }];
};

const withLayers = (item: InventoryItem, layers: InventoryCostLayer[]): InventoryItem => {
  const allLayers = sortLayers(layers);
  const remaining = allLayers.filter((layer) => layer.qtyRemaining > 0);
  const qtyOnHand = remaining.reduce((sum, layer) => sum + layer.qtyRemaining, 0);
  const totalValue = remaining.reduce((sum, layer) => sum + layer.qtyRemaining * layer.unitCost, 0);
  return {
    ...item,
    // Keep exhausted layers as provenance for later audit and return workflows.
    fifoLayers: allLayers,
    qtyOnHand,
    totalValue,
    fifoUnitCost: remaining[0]?.unitCost ?? 0,
    lotNumber: remaining[0]?.lotNumber ?? item.lotNumber,
  };
};

export const receiveFifoStock = (
  item: InventoryItem,
  input: {
    layerId: string;
    lotNumber: string;
    receivedDate: string;
    referenceDoc: string;
    quantity: number;
    unitCost: number;
  }
): FifoResult => {
  if (!input.layerId.trim() || !input.receivedDate.trim() || !input.referenceDoc.trim()) {
    return { ok: false, message: 'شناسه لایه، تاریخ و مرجع رسید FIFO الزامی است.' };
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0 ||
      !Number.isFinite(input.unitCost) || input.unitCost < 0) {
    return { ok: false, message: 'مقدار یا بهای واحد لایه FIFO معتبر نیست.' };
  }
  const current = getFifoLayers(item);
  if (current.some((layer) => layer.id === input.layerId)) {
    return { ok: false, message: 'شناسه لایه FIFO تکراری است.' };
  }
  if (current.some((layer) => !isValidLayer(layer))) {
    return { ok: false, message: 'اطلاعات یکی از لایه‌های FIFO موجود نامعتبر است.' };
  }
  const layer: InventoryCostLayer = {
    id: input.layerId,
    lotNumber: input.lotNumber.trim() || input.layerId,
    receivedDate: input.receivedDate,
    referenceDoc: input.referenceDoc,
    qtyReceived: input.quantity,
    qtyRemaining: input.quantity,
    unitCost: input.unitCost,
  };
  const next = withLayers(item, [...current, layer]);
  return { ok: true, item: next, totalCost: input.quantity * input.unitCost, consumed: [] };
};

export const consumeFifoStock = (
  item: InventoryItem,
  quantity: number,
  lotNumber?: string
): FifoResult => {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { ok: false, message: 'مقدار خروج FIFO باید عددی مثبت باشد.' };
  }
  const current = getFifoLayers(item);
  if (current.some((layer) => !isValidLayer(layer))) {
    return { ok: false, message: 'اطلاعات یکی از لایه‌های FIFO موجود نامعتبر است.' };
  }
  const candidates = sortLayers(current).filter((layer) =>
    layer.qtyRemaining > 0 && (!lotNumber || layer.lotNumber === lotNumber)
  );
  const available = candidates.reduce((sum, layer) => sum + layer.qtyRemaining, 0);
  if (available + 1e-9 < quantity) {
    return {
      ok: false,
      message: lotNumber
        ? `موجودی لات ${lotNumber} برای خروج کافی نیست؛ موجودی لات: ${available}.`
        : `موجودی لایه‌های FIFO کافی نیست؛ موجودی قابل مصرف: ${available}.`,
    };
  }

  let remainingToConsume = quantity;
  let totalCost = 0;
  const consumed: FifoConsumption[] = [];
  const updated = current.map((layer) => {
    if (remainingToConsume <= 1e-9 || layer.qtyRemaining <= 0 ||
        (lotNumber && layer.lotNumber !== lotNumber)) return layer;
    const take = Math.min(layer.qtyRemaining, remainingToConsume);
    remainingToConsume -= take;
    totalCost += take * layer.unitCost;
    consumed.push({
      layerId: layer.id,
      lotNumber: layer.lotNumber,
      quantity: take,
      unitCost: layer.unitCost,
      totalCost: take * layer.unitCost,
    });
    return { ...layer, qtyRemaining: Math.max(0, layer.qtyRemaining - take) };
  });
  return { ok: true, item: withLayers(item, updated), totalCost, consumed };
};
