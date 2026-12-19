import { InventoryCostLayer, InventoryItem, WarehouseMovement } from '../types';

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

export interface FifoWarehouseTransferResult {
  ok: true;
  sourceItem: InventoryItem;
  destinationItem: InventoryItem;
  totalCost: number;
  movements: WarehouseMovement[];
  layerTrace: Array<{ sourceLayerId: string; destinationLayerId: string; lotNumber: string; quantity: number; unitCost: number; totalCost: number }>;
}

export type FifoWarehouseTransferPlan =
  | FifoWarehouseTransferResult
  | { ok: false; message: string };

export const planFifoWarehouseTransfer = (input: {
  source: InventoryItem;
  destination: InventoryItem;
  quantity: number;
  date: string;
  referenceDoc: string;
}): FifoWarehouseTransferPlan => {
  const { source, destination, quantity, date, referenceDoc } = input;
  if (source.id === destination.id || source.sku !== destination.sku || source.warehouse === destination.warehouse) {
    return { ok: false, message: 'کالای مبدأ و مقصد باید یک کد کالا و دو انبار متفاوت داشته باشند.' };
  }
  if (!Number.isFinite(quantity) || quantity <= 0 || !date.trim() || !referenceDoc.trim()) {
    return { ok: false, message: 'مقدار انتقال، تاریخ و شماره مرجع باید معتبر باشند.' };
  }
  const issued = consumeFifoStock(source, quantity);
  if (!issued.ok) return { ok: false, message: issued.message };
  let receivedItem = destination;
  const layerTrace: FifoWarehouseTransferResult['layerTrace'] = [];
  for (let index = 0; index < issued.consumed.length; index += 1) {
    const part = issued.consumed[index];
    const destinationLayerId = `transfer-${referenceDoc}-${index + 1}-${part.layerId}`;
    const receipt = receiveFifoStock(receivedItem, {
      layerId: destinationLayerId,
      lotNumber: part.lotNumber,
      receivedDate: date,
      referenceDoc: `${referenceDoc} | ${part.layerId}`,
      quantity: part.quantity,
      unitCost: part.unitCost,
    });
    if (!receipt.ok) return receipt;
    receivedItem = receipt.item;
    layerTrace.push({
      sourceLayerId: part.layerId,
      destinationLayerId,
      lotNumber: part.lotNumber,
      quantity: part.quantity,
      unitCost: part.unitCost,
      totalCost: part.totalCost,
    });
  }
  const movements: WarehouseMovement[] = [
    {
      id: `m-transfer-out-${referenceDoc}`, date, type: 'انتقال', sku: source.sku,
      itemName: source.name, qty: quantity, unitCost: issued.totalCost / quantity,
      referenceDoc, warehouse: source.warehouse,
    },
    {
      id: `m-transfer-in-${referenceDoc}`, date, type: 'انتقال', sku: destination.sku,
      itemName: destination.name, qty: quantity, unitCost: issued.totalCost / quantity,
      referenceDoc, warehouse: destination.warehouse,
    },
  ];
  return {
    ok: true,
    sourceItem: issued.item,
    destinationItem: receivedItem,
    totalCost: issued.totalCost,
    movements,
    layerTrace,
  };
};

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


import type { InvoiceFifoConsumptionRecord, InvoiceRecord } from '../types';

export interface InvoiceFifoPostingPlan {
  ok: true;
  inventory: InventoryItem[];
  movements: WarehouseMovement[];
  inventoryCost: number;
  inventoryValueAdded: number;
  consumptions: InvoiceFifoConsumptionRecord[];
}

export type InvoiceFifoPostingResult =
  | InvoiceFifoPostingPlan
  | { ok: false; message: string };

/**
 * Build a complete in-memory stock posting plan. Nothing is persisted here;
 * callers must validate the accounting voucher before committing this plan.
 */
export const buildInvoiceFifoPostingPlan = (
  inventory: InventoryItem[],
  invoice: InvoiceRecord,
  sourceInvoices: InvoiceRecord[] = []
): InvoiceFifoPostingResult => {
  if (!invoice.items.length) return { ok: false, message: 'فاکتور فاقد ردیف کالاست و قابل ثبت در کاردکس نیست.' };
  if (!['sale', 'purchase', 'waste', 'sale_return', 'purchase_return'].includes(invoice.invoiceType)) {
    return { ok: false, message: 'نوع فاکتور برای ثبت گردش FIFO پشتیبانی نمی‌شود.' };
  }

  const date = invoice.date || '0000/00/00';
  const working = new Map(inventory.map((item) => [item.id, item]));
  const movements: WarehouseMovement[] = [];
  const consumptions: InvoiceFifoConsumptionRecord[] = [];
  let inventoryCost = 0;
  let inventoryValueAdded = 0;
  const rawSubtotal = invoice.items.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const lineDiscountTotal = invoice.items.reduce((sum, line) =>
    sum + line.quantity * line.unitPrice * line.discountPct / 100, 0
  );
  const afterLineDiscount = Math.max(0, rawSubtotal - lineDiscountTotal);
  const invoiceLevelDiscount = Math.max(0, (invoice.discountAmount || 0) - lineDiscountTotal);
  const invoiceDiscountFactor = afterLineDiscount > 0
    ? Math.max(0, Math.min(1, (afterLineDiscount - invoiceLevelDiscount) / afterLineDiscount))
    : 1;

  if (invoice.invoiceType === 'sale_return' || invoice.invoiceType === 'purchase_return') {
    const source = sourceInvoices.find((entry) => entry.id === invoice.sourceInvoiceId);
    const expectedType = invoice.invoiceType === 'sale_return' ? 'sale' : 'purchase';
    if (!source || source.invoiceType !== expectedType || !source.stockPosted) {
      return { ok: false, message: 'فاکتور مبدأ معتبر و ثبت‌شده برای برگشت انتخاب نشده است.' };
    }
    if (source.warehouse !== invoice.warehouse) {
      return { ok: false, message: 'انبار فاکتور برگشت باید با انبار فاکتور مبدأ یکسان باشد.' };
    }
    const partiesMatch = source.partyCode && invoice.partyCode
      ? source.partyCode.trim() === invoice.partyCode.trim()
      : source.partyName.trim().toLocaleLowerCase() === invoice.partyName.trim().toLocaleLowerCase();
    if (!partiesMatch || !source.partyName.trim() || !invoice.partyName.trim()) {
      return { ok: false, message: 'طرف‌حساب فاکتور برگشت باید با طرف‌حساب فاکتور مبدأ یکسان باشد.' };
    }
    const priorReturns = sourceInvoices.filter((entry) =>
      entry.invoiceType === invoice.invoiceType && entry.sourceInvoiceId === source.id && entry.stockPosted
    );
    for (const line of invoice.items) {
      if (!line.sourceLineId) return { ok: false, message: `ردیف ${line.productName} به ردیف فاکتور مبدأ متصل نشده است.` };
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) return { ok: false, message: 'مقدار برگشت باید عددی مثبت باشد.' };
      const sourceLine = source.items.find((entry) => entry.id === line.sourceLineId && entry.sku === line.sku);
      if (!sourceLine) return { ok: false, message: `ردیف مبدأ برای کالای ${line.sku} پیدا نشد.` };
      const alreadyReturned = priorReturns.reduce((sum, entry) =>
        sum + entry.items.filter((row) => row.sourceLineId === line.sourceLineId).reduce((n, row) => n + row.quantity, 0), 0
      );
      if (alreadyReturned + line.quantity > sourceLine.quantity + 1e-9) {
        return { ok: false, message: `مقدار برگشت از مقدار ردیف فاکتور مبدأ بیشتر است؛ با احتساب برگشت‌های قبلی: ${alreadyReturned}.` };
      }
      const item = [...working.values()].find((entry) =>
        entry.sku === line.sku && entry.warehouse === invoice.warehouse
      );
      if (!item) return { ok: false, message: `کالا با کد ${line.sku} در انبار انتخاب‌شده پیدا نشد.` };

      if (invoice.invoiceType === 'purchase_return') {
        const sourceLayerId = `fifo-${source.id}-${sourceLine.id}`;
        const layers = getFifoLayers(item);
        const sourceLayer = layers.find((layer) => layer.id === sourceLayerId);
        if (!sourceLayer || !isValidLayer(sourceLayer) || sourceLayer.qtyRemaining + 1e-9 < line.quantity) {
          return { ok: false, message: 'موجودی باقی‌مانده در لایه خرید مبدأ برای برگشت کافی نیست.' };
        }
        const updatedLayers = layers.map((layer) => layer.id === sourceLayerId
          ? { ...layer, qtyRemaining: Math.max(0, layer.qtyRemaining - line.quantity) }
          : layer);
        working.set(item.id, withLayers(item, updatedLayers));
        const totalCost = line.quantity * sourceLayer.unitCost;
        inventoryCost += totalCost;
        consumptions.push({
          invoiceLineId: line.id, inventoryItemId: item.id, sku: line.sku,
          layerId: sourceLayer.id, lotNumber: sourceLayer.lotNumber,
          quantity: line.quantity, unitCost: sourceLayer.unitCost, totalCost,
        });
        movements.push({
          id: `m-inv-${invoice.id}-${line.id}-return`, date, type: 'خروج',
          sku: line.sku, itemName: item.name, qty: line.quantity,
          unitCost: sourceLayer.unitCost, referenceDoc: invoice.invoiceNumber, warehouse: invoice.warehouse,
        });
      } else {
        const sourceParts = (source.fifoConsumptions ?? []).filter((entry) => entry.invoiceLineId === sourceLine.id);
        if (!sourceParts.length) return { ok: false, message: 'سابقه مصرف FIFO برای ردیف فاکتور فروش مبدأ موجود نیست.' };
        let remaining = line.quantity;
        for (const part of sourceParts) {
          const previouslyRestored = priorReturns.reduce((sum, entry) =>
            sum + (entry.fifoConsumptions ?? []).filter((record) =>
              record.invoiceLineId === entry.items.find((row) => row.sourceLineId === sourceLine.id)?.id &&
              record.layerId === part.layerId
            ).reduce((n, record) => n + record.quantity, 0), 0
          );
          const availableToReturn = Math.max(0, part.quantity - previouslyRestored);
          const take = Math.min(remaining, availableToReturn);
          if (take <= 1e-9) continue;
          const layerId = `fifo-return-${invoice.id}-${line.id}-${part.layerId}`;
          const received = receiveFifoStock(working.get(item.id) ?? item, {
            layerId, lotNumber: part.lotNumber, receivedDate: date,
            referenceDoc: invoice.invoiceNumber, quantity: take, unitCost: part.unitCost,
          });
          if (!received.ok) return received;
          working.set(item.id, received.item);
          const totalCost = take * part.unitCost;
          inventoryCost += totalCost;
          consumptions.push({
            invoiceLineId: line.id, inventoryItemId: item.id, sku: line.sku,
            layerId: part.layerId, lotNumber: part.lotNumber,
            quantity: take, unitCost: part.unitCost, totalCost,
          });
          movements.push({
            id: `m-inv-${invoice.id}-${line.id}-return-${part.layerId}`,
            date, type: 'ورود', sku: line.sku, itemName: item.name,
            qty: take, unitCost: part.unitCost, referenceDoc: invoice.invoiceNumber, warehouse: invoice.warehouse,
          });
          remaining -= take;
          if (remaining <= 1e-9) break;
        }
        if (remaining > 1e-9) return { ok: false, message: 'مقدار برگشت از مقدار مصرف‌شده و برگشت‌نشده فاکتور فروش مبدأ بیشتر است.' };
      }
    }
    return {
      ok: true, inventory: inventory.map((item) => working.get(item.id) ?? item),
      movements, inventoryCost, inventoryValueAdded: invoice.invoiceType === 'sale_return' ? inventoryCost : 0,
      consumptions,
    };
  }

  for (const line of invoice.items) {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0 ||
        !Number.isFinite(line.unitPrice) || line.unitPrice < 0 ||
        !Number.isFinite(line.discountPct) || line.discountPct < 0 || line.discountPct > 100) {
      return { ok: false, message: 'مقدار، قیمت یا تخفیف یکی از ردیف‌های فاکتور معتبر نیست.' };
    }
    const item = [...working.values()].find((entry) =>
      entry.sku === line.sku && entry.warehouse === invoice.warehouse
    );
    if (!item) return { ok: false, message: `کالا با کد ${line.sku} در انبار انتخاب‌شده پیدا نشد.` };

    if (invoice.invoiceType === 'purchase') {
      // VAT is excluded from inventory cost. Line discount is applied before receipt.
      const unitCost = line.unitPrice * (1 - line.discountPct / 100) * invoiceDiscountFactor;
      const received = receiveFifoStock(item, {
        layerId: `fifo-${invoice.id}-${line.id}`,
        lotNumber: line.lotNumber?.trim() || `LOT-${invoice.invoiceNumber}-${line.id}`,
        receivedDate: date,
        referenceDoc: invoice.invoiceNumber,
        quantity: line.quantity,
        unitCost,
      });
      if (!received.ok) return received;
      working.set(item.id, received.item);
      inventoryValueAdded += received.totalCost;
      // Preserve the exact source FIFO layer on the canonical purchase invoice.
      // Supplier returns can then reverse this receipt without guessing a cost layer.
      consumptions.push({
        invoiceLineId: line.id,
        inventoryItemId: item.id,
        sku: line.sku,
        layerId: `fifo-${invoice.id}-${line.id}`,
        lotNumber: line.lotNumber?.trim() || `LOT-${invoice.invoiceNumber}-${line.id}`,
        quantity: line.quantity,
        unitCost,
        totalCost: received.totalCost,
      });
      movements.push({
        id: `m-inv-${invoice.id}-${line.id}`,
        date,
        type: 'ورود',
        sku: line.sku,
        itemName: item.name,
        qty: line.quantity,
        unitCost,
        referenceDoc: invoice.invoiceNumber,
        warehouse: invoice.warehouse,
      });
      continue;
    }

    const consumed = consumeFifoStock(item, line.quantity);
    if (!consumed.ok) {
      return { ok: false, message: `ردیف ${line.productName}: ${consumed.message}` };
    }
    working.set(item.id, consumed.item);
    inventoryCost += consumed.totalCost;
    consumed.consumed.forEach((part) => consumptions.push({
      invoiceLineId: line.id,
      inventoryItemId: item.id,
      sku: line.sku,
      layerId: part.layerId,
      lotNumber: part.lotNumber,
      quantity: part.quantity,
      unitCost: part.unitCost,
      totalCost: part.totalCost,
    }));
    consumed.consumed.forEach((part, index) => movements.push({
      id: `m-inv-${invoice.id}-${line.id}-${index + 1}`,
      date,
      type: 'خروج',
      sku: line.sku,
      itemName: item.name,
      qty: part.quantity,
      unitCost: part.unitCost,
      referenceDoc: invoice.invoiceNumber,
      warehouse: invoice.warehouse,
    }));
  }

  return { ok: true, inventory: inventory.map((item) => working.get(item.id) ?? item), movements, inventoryCost, inventoryValueAdded, consumptions };
};
