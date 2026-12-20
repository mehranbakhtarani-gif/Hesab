import {
  BankLoanRecord,
  BankTransaction,
  BomFormulaRecord,
  ChequeItem,
  CompanySettings,
  CurrencyUnit,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  ImportDossier,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  LedgerStatus,
  MonthlyAnalyticsPoint,
  NavTab,
  PartyRecord,
  TrialBalanceRow,
  WarehouseMovement,
} from '../types';
import {
  formatCompactRial,
  getInvoiceDaysOverdue,
  getTodayShamsi,
  INITIAL_JOURNAL_ENTRIES,
  INITIAL_TRIAL_BALANCE,
  isDateInShamsiRange,
  normalizeDigitsToAscii,
  normalizeFuzzyText,
  REPORTS_12MONTH_ANALYTICS,
  toPersianDigits,
} from './accountingData';

/* ============================================================================
 * 1. FIFO INVENTORY LOT & COGS ENGINE
 * ============================================================================ */

export function seedInitialFifoLayers(inventory: InventoryItem[]): FifoCostLayer[] {
  return inventory
    .filter((item) => item.qtyOnHand > 0)
    .map((item) => ({
      id: `fifo-seed-${item.sku}`,
      sku: item.sku,
      productName: item.name,
      warehouse: item.warehouse,
      date: item.lastBatchDate || '۱۴۰۴/۰۹/۰۱',
      lotNumber: item.lotNumber || 'LOT-BASE',
      initialQty: item.qtyOnHand,
      remainingQty: item.qtyOnHand,
      unitCost: item.fifoUnitCost || Math.round(item.totalValue / Math.max(1, item.qtyOnHand)),
      sourceDoc: 'OPENING-FIFO',
    }));
}

export interface FifoInvoiceResult {
  nextInventory: InventoryItem[];
  nextFifoLayers: FifoCostLayer[];
  newMovements: WarehouseMovement[];
  totalCogsIrr: number;
  fifoConsumptions?: InvoiceRecord['fifoConsumptions'];
  error?: string;
}

export function applyInvoiceInventoryAndFifo(params: {
  invoice: InvoiceRecord;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  sourceInvoice?: InvoiceRecord;
  sourceFifoDocuments?: string[];
  sourceFifoLayerIds?: string[];
  existingInvoices?: InvoiceRecord[];
}): FifoInvoiceResult {
  const { invoice, inventory, fifoLayers, sourceInvoice, sourceFifoDocuments = [], sourceFifoLayerIds = [], existingInvoices = [] } = params;
  if (invoice.invoiceType === 'purchase_return' &&
      (!invoice.sourceInvoiceId || !sourceInvoice || sourceInvoice.id !== invoice.sourceInvoiceId ||
       sourceInvoice.invoiceType !== 'purchase' || !sourceInvoice.stockPosted ||
       (sourceFifoDocuments.length === 0 && sourceFifoLayerIds.length === 0))) {
    return {
      nextInventory: inventory,
      nextFifoLayers: fifoLayers,
      newMovements: [],
      totalCogsIrr: 0,
      error: 'مرجوعی خرید باید به فاکتور خرید ثبت‌شده و لایه‌های رسید همان فاکتور متصل باشد.',
    };
  }

  if (invoice.invoiceType === 'sale_return') {
    if (!invoice.sourceInvoiceId || !sourceInvoice || sourceInvoice.id !== invoice.sourceInvoiceId ||
        sourceInvoice.invoiceType !== 'sale' || !sourceInvoice.stockPosted ||
        sourceInvoice.partyName.trim() !== invoice.partyName.trim() ||
        (sourceInvoice.partyCode && invoice.partyCode && sourceInvoice.partyCode !== invoice.partyCode)) {
      return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
        error: 'مرجوعی فروش باید به فاکتور فروش ثبت‌شده همان مشتری متصل باشد.' };
    }
    const priorReturns = existingInvoices.filter((entry) =>
      entry.invoiceType === 'sale_return' && entry.sourceInvoiceId === sourceInvoice.id && entry.stockPosted);
    const returnSourceLineIds = new Set<string>();
    for (const line of invoice.items) {
      const sourceLine = sourceInvoice.items.find((candidate) => candidate.id === line.sourceLineId);
      if (!sourceLine || sourceLine.sku !== line.sku ||
          !Number.isFinite(line.quantity) || line.quantity <= 0) {
        return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: 'هر ردیف مرجوعی باید به ردیف کالای مشخصی از فاکتور فروش مبدأ متصل باشد.' };
      }
      if (returnSourceLineIds.has(sourceLine.id)) {
        return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: 'هر ردیف فاکتور مبدأ فقط یک‌بار در هر سند مرجوعی قابل انتخاب است.' };
      }
      returnSourceLineIds.add(sourceLine.id);
      const alreadyReturned = priorReturns.reduce((sum, prior) => sum + prior.items
        .filter((returned) => returned.sourceLineId === sourceLine.id)
        .reduce((qty, returned) => qty + returned.quantity, 0), 0);
      if (alreadyReturned + line.quantity > sourceLine.quantity + 1e-8) {
        return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: `مقدار مرجوعی کالا ${line.sku} از مقدار فروش فاکتور مبدأ بیشتر است.` };
      }
      if (!inventory.some((item) => item.sku === line.sku)) {
        return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: `کالای ${line.sku} در فهرست موجودی جاری پیدا نشد؛ مرجوعی متوقف شد.` };
      }
      const sourceAllocations = (sourceInvoice.fifoConsumptions ?? [])
        .filter((allocation) => allocation.invoiceLineId === sourceLine.id);
      if (!sourceAllocations.length) {
        return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: `برای ردیف ${line.sku} در فاکتور ${sourceInvoice.invoiceNumber} هیچ سابقه مصرف FIFO ثبت نشده است. کاردکس فروش مبدأ را بررسی کنید.` };
      }
      if (sourceAllocations.some((allocation) => !allocation.layerId || !Number.isFinite(allocation.quantity) || allocation.quantity <= 0 ||
            !Number.isFinite(allocation.unitCost) || allocation.unitCost < 0 ||
            !Number.isFinite(allocation.totalCost) ||
            Math.abs(allocation.totalCost - allocation.quantity * allocation.unitCost) > 1)) {
        return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: `سابقه مصرف FIFO ردیف ${line.sku} در فاکتور ${sourceInvoice.invoiceNumber} ناقص یا نامعتبر است. بهای لایه‌های فروش مبدأ باید بررسی شود.` };
      }
      if (Math.abs(sourceAllocations.reduce((sum, allocation) => sum + allocation.quantity, 0) - sourceLine.quantity) > 1e-8) {
        const allocatedQty = sourceAllocations.reduce((sum, allocation) => sum + allocation.quantity, 0);
        const formatQty = (quantity: number) => quantity.toLocaleString('fa-IR', { maximumFractionDigits: 8 });
        return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: `مجموع مقدار لایه‌های FIFO ردیف ${line.sku} با مقدار فروش در فاکتور ${sourceInvoice.invoiceNumber} برابر نیست. مقدار فروش: ${formatQty(sourceLine.quantity)}، مجموع لایه‌ها: ${formatQty(allocatedQty)}. کاردکس فروش مبدأ را بررسی کنید.` };
      }
      const priorByLayer = new Map<string, number>();
      for (const prior of priorReturns) for (const allocation of prior.fifoConsumptions ?? []) {
        if (allocation.sourceInvoiceLineId === sourceLine.id) {
          priorByLayer.set(allocation.layerId, (priorByLayer.get(allocation.layerId) ?? 0) + allocation.quantity);
        }
      }
      let available = line.quantity;
      for (const allocation of sourceAllocations) {
        const remaining = allocation.quantity - (priorByLayer.get(allocation.layerId) ?? 0);
        if (remaining <= 0) continue;
        const take = Math.min(remaining, available);
        available -= take;
        if (available <= 1e-8) { available = 0; break; }
      }
      if (available > 0) {
        return { nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: `تخصیص لایه‌های FIFO برای مرجوعی ${line.sku} با مقدار برگشتی سازگار نیست.` };
      }
    }
  }

  // Proforma invoices do not alter physical stock or FIFO cost layers until converted
  if (invoice.invoiceType === 'proforma' || invoice.status === 'ابطال‌شده') {
    return {
      nextInventory: inventory,
      nextFifoLayers: fifoLayers,
      newMovements: [],
      totalCogsIrr: 0,
    };
  }

  const nextLayers = fifoLayers.map((l) => ({ ...l }));
  const nextInventory = inventory.map((i) => ({ ...i }));
  const newMovements: WarehouseMovement[] = [];
  const fifoConsumptions: NonNullable<InvoiceRecord['fifoConsumptions']> = [];
  let totalCogsIrr = 0;

  const isInbound = invoice.invoiceType === 'purchase' || invoice.invoiceType === 'sale_return';
  const isOutbound =
    invoice.invoiceType === 'sale' ||
    invoice.invoiceType === 'waste' ||
    invoice.invoiceType === 'purchase_return';

  for (let idx = 0; idx < invoice.items.length; idx += 1) {
    const line = invoice.items[idx];
    if (!line || line.quantity <= 0) continue;

    const invIdx = nextInventory.findIndex(
      (it) =>
        it.sku === line.sku ||
        (line.productName && it.name.includes(line.productName.slice(0, 12)))
    );
    const invItem = invIdx >= 0 ? nextInventory[invIdx] : null;
    const targetSku = invItem?.sku ?? line.sku;

    if (isOutbound) {
      let qtyRemainingToIssue = line.quantity;
      let lineCogs = 0;

      // Consume oldest active layers matching SKU (chronological FIFO order)
      const matchingLayers = nextLayers
        .filter((l) =>
          l.sku === targetSku &&
          l.remainingQty > 0 &&
          (invoice.invoiceType !== 'purchase_return' ||
            ((sourceFifoDocuments.includes(l.sourceDoc) || sourceFifoLayerIds.includes(l.id)) &&
             (!invItem || l.warehouse === invItem.warehouse)))
        )
        .sort((a, b) =>
          normalizeDigitsToAscii(a.date).localeCompare(normalizeDigitsToAscii(b.date), 'en')
        );

      if (invoice.invoiceType === 'purchase_return') {
        const sourceQtyAvailable = matchingLayers.reduce((sum, layer) => sum + layer.remainingQty, 0);
        if (sourceQtyAvailable < line.quantity) {
          return {
            nextInventory: inventory,
            nextFifoLayers: fifoLayers,
            newMovements: [],
            totalCogsIrr: 0,
            error: `موجودی قابل مرجوعی از فاکتور مبدأ برای کالا ${line.sku} کافی نیست؛ احتمال فروش یا مرجوعی قبلی وجود دارد.`,
          };
        }
      }

      for (const layer of matchingLayers) {
        if (qtyRemainingToIssue <= 0) break;
        const take = Math.min(layer.remainingQty, qtyRemainingToIssue);
        layer.remainingQty -= take;
        qtyRemainingToIssue -= take;
        lineCogs += take * layer.unitCost;
        if (invoice.invoiceType === 'sale') fifoConsumptions.push({
          invoiceLineId: line.id, inventoryItemId: invItem?.id ?? targetSku, sku: targetSku,
          layerId: layer.id, lotNumber: layer.lotNumber, quantity: take, unitCost: layer.unitCost,
          totalCost: take * layer.unitCost,
        });
      }

      // A sale must retain the actual layer allocation for future returns.
      // Reject the whole posting if any part would require an estimated cost.
      if (invoice.invoiceType === 'sale' && qtyRemainingToIssue > 1e-8) {
        return {
          nextInventory: inventory, nextFifoLayers: fifoLayers, newMovements: [], totalCogsIrr: 0,
          error: `لایه‌های FIFO برای فروش کالای ${line.sku} به اندازه کافی ثبت نشده‌اند؛ ابتدا کاردکس کالا را بررسی کنید.`,
        };
      }

      // Other legacy outbound issues retain the existing fallback.
      if (qtyRemainingToIssue > 0 && invoice.invoiceType !== 'purchase_return' && invoice.invoiceType !== 'sale') {
        const fallbackUnitCost =
          invItem?.fifoUnitCost || Math.round(line.unitPrice * 0.78);
        lineCogs += qtyRemainingToIssue * fallbackUnitCost;
      }

      const roundedLineCogs = Math.round(lineCogs);
      totalCogsIrr += roundedLineCogs;
      const avgLineCost = Math.round(roundedLineCogs / Math.max(1, line.quantity));

      if (invItem && invIdx >= 0) {
        const nextQty = Math.max(0, invItem.qtyOnHand - line.quantity);
        const remainingSkuLayers = nextLayers.filter(
          (l) => l.sku === targetSku && l.remainingQty > 0
        );
        const nextValue =
          remainingSkuLayers.length > 0
            ? Math.round(
                remainingSkuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
              )
            : nextQty * invItem.fifoUnitCost;
        const nextUnitCost =
          remainingSkuLayers.length > 0
            ? remainingSkuLayers[0].unitCost
            : invItem.fifoUnitCost;
        const nextCartons = Math.max(
          0,
          invItem.cartonCount - (line.cartonCount ?? Math.round(line.quantity / 25))
        );

        nextInventory[invIdx] = {
          ...invItem,
          qtyOnHand: nextQty,
          cartonCount: nextCartons,
          fifoUnitCost: nextUnitCost,
          totalValue: nextValue,
          lastBatchDate: invoice.date || getTodayShamsi(),
        };
      }

      newMovements.push({
        id: `m-fifo-${Date.now()}-${idx}`,
        date: invoice.date || getTodayShamsi(),
        type: 'خروج',
        sku: targetSku,
        itemName: line.productName,
        qty: line.quantity,
        unitCost: avgLineCost,
        referenceDoc: invoice.invoiceNumber,
        warehouse: invoice.warehouse || invItem?.warehouse || 'انبار مرکزی FIFO',
      });
    } else if (isInbound) {
      const returnAllocations = invoice.invoiceType === 'sale_return'
        ? (() => {
            const sourceLine = sourceInvoice!.items.find((candidate) => candidate.id === line.sourceLineId)!;
            const sourceAllocations = (sourceInvoice!.fifoConsumptions ?? [])
              .filter((allocation) => allocation.invoiceLineId === sourceLine.id);
            const priorByLayer = new Map<string, number>();
            for (const prior of existingInvoices.filter((entry) =>
              entry.invoiceType === 'sale_return' && entry.sourceInvoiceId === sourceInvoice!.id && entry.stockPosted)) {
              for (const allocation of prior.fifoConsumptions ?? []) if (allocation.sourceInvoiceLineId === sourceLine.id) {
                priorByLayer.set(allocation.layerId, (priorByLayer.get(allocation.layerId) ?? 0) + allocation.quantity);
              }
            }
            let remaining = line.quantity;
            const allocations: typeof sourceAllocations = [];
            for (const allocation of sourceAllocations) {
              const available = allocation.quantity - (priorByLayer.get(allocation.layerId) ?? 0);
              if (available <= 0 || remaining <= 0) continue;
              const take = Math.min(available, remaining);
              allocations.push({ ...allocation, quantity: take, totalCost: take * allocation.unitCost });
              remaining -= take;
            }
            return allocations;
          })()
        : [];
      const unitCost = invoice.invoiceType === 'sale_return'
        ? 0
        : Math.round(line.unitPrice * (1 - (line.discountPct || 0) / 100));
      if (invoice.invoiceType === 'sale_return') {
        for (const [allocationIndex, allocation] of returnAllocations.entries()) {
          const layerId = `fifo-return-${invoice.invoiceNumber}-${idx}-${allocationIndex}`;
          nextLayers.push({
            id: layerId, sku: targetSku, productName: line.productName,
            warehouse: invoice.warehouse || invItem?.warehouse || 'انبار مرکزی FIFO',
            date: invoice.date || getTodayShamsi(), lotNumber: allocation.lotNumber,
            initialQty: allocation.quantity, remainingQty: allocation.quantity,
            unitCost: allocation.unitCost, sourceDoc: invoice.invoiceNumber,
          });
          fifoConsumptions.push({
            invoiceLineId: line.id, sourceInvoiceLineId: line.sourceLineId,
            inventoryItemId: allocation.inventoryItemId, sku: targetSku,
            layerId: allocation.layerId, lotNumber: allocation.lotNumber,
            quantity: allocation.quantity, unitCost: allocation.unitCost, totalCost: allocation.totalCost,
          });
          totalCogsIrr += allocation.totalCost;
        }
      } else {
        nextLayers.push({
          id: `fifo-${invoice.invoiceNumber}-${idx}-${Date.now()}`,
          sku: targetSku, productName: line.productName,
          warehouse: invoice.warehouse || invItem?.warehouse || 'انبار مرکزی FIFO',
          date: invoice.date || getTodayShamsi(),
          lotNumber: line.lotNumber || invItem?.lotNumber || `LOT-${String(Date.now()).slice(-4)}`,
          initialQty: line.quantity, remainingQty: line.quantity, unitCost, sourceDoc: invoice.invoiceNumber,
        });
      }

      if (invItem && invIdx >= 0) {
        const nextQty = invItem.qtyOnHand + line.quantity;
        const remainingSkuLayers = nextLayers.filter(
          (l) => l.sku === targetSku && l.remainingQty > 0
        );
        const nextValue = Math.round(
          remainingSkuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
        );
        const nextUnitCost =
          remainingSkuLayers.length > 0 ? remainingSkuLayers[0].unitCost : unitCost;

        nextInventory[invIdx] = {
          ...invItem,
          qtyOnHand: nextQty,
          cartonCount:
            invItem.cartonCount + (line.cartonCount ?? Math.max(1, Math.round(line.quantity / 25))),
          fifoUnitCost: nextUnitCost,
          purchasePrice: invoice.invoiceType === 'purchase' ? unitCost : invItem.purchasePrice,
          totalValue: nextValue,
          lastBatchDate: invoice.date || getTodayShamsi(),
        };
      }

      newMovements.push({
        id: `m-fifo-in-${Date.now()}-${idx}`,
        date: invoice.date || getTodayShamsi(),
        type: 'ورود',
        sku: targetSku,
        itemName: line.productName,
        qty: line.quantity,
        unitCost: invoice.invoiceType === 'sale_return'
          ? Math.round(returnAllocations.reduce((sum, allocation) => sum + allocation.totalCost, 0) / line.quantity)
          : unitCost,
        referenceDoc: invoice.invoiceNumber,
        warehouse: invoice.warehouse || invItem?.warehouse || 'انبار مرکزی FIFO',
      });
    }
  }

  return {
    nextInventory,
    nextFifoLayers: nextLayers,
    newMovements,
    totalCogsIrr,
    ...(fifoConsumptions.length ? { fifoConsumptions } : {}),
  };
}

/* ============================================================================
 * 2. AUTOMATED DOUBLE-ENTRY VOUCHER BUILDERS (100% BALANCED DEBIT == CREDIT)
 * ============================================================================ */

function normalizeBalancedLines(
  lines: NonNullable<JournalEntry['lineItems']>
): { lines: NonNullable<JournalEntry['lineItems']>; total: number } {
  const clean = lines.filter((l) => l.debit > 0 || l.credit > 0);
  const sumDr = clean.reduce((s, l) => s + Math.round(l.debit), 0);
  const sumCr = clean.reduce((s, l) => s + Math.round(l.credit), 0);
  if (sumDr !== sumCr && clean.length > 0) {
    const diff = sumDr - sumCr;
    // Correct 1-rial rounding differences cleanly on the final opposing line
    if (Math.abs(diff) <= 10) {
      const targetIdx = clean.findIndex((l) => (diff > 0 ? l.credit > 0 : l.debit > 0));
      if (targetIdx >= 0) {
        if (diff > 0) clean[targetIdx].credit += diff;
        else clean[targetIdx].debit += Math.abs(diff);
      }
    }
  }
  const finalTotal = clean.reduce((s, l) => s + Math.round(l.debit), 0);
  return {
    lines: clean.map((l) => ({
      ...l,
      debit: Math.round(l.debit),
      credit: Math.round(l.credit),
    })),
    total: finalTotal,
  };
}

export function buildInvoiceAutoJournal(params: {
  invoice: InvoiceRecord;
  docNumber: string;
  totalCogsIrr: number;
}): JournalEntry | null {
  const { invoice, docNumber, totalCogsIrr } = params;
  if (invoice.invoiceType === 'proforma' || invoice.status === 'ابطال‌شده') {
    return null;
  }

  const netSaleOrPurchase = Math.max(0, invoice.amount - invoice.vatAmount);
  const vat = Math.max(0, invoice.vatAmount);
  // A supplier return reduces FIFO stock at its carrying cost, not at an arbitrary invoice price.
  // Until a variance account/policy is defined, reject any return whose FIFO cost differs.
  if (invoice.invoiceType === 'purchase_return' && Math.round(totalCogsIrr) !== netSaleOrPurchase) return null;
  const paid = Math.min(invoice.amount, Math.max(0, invoice.paidAmount));
  const unpaid = Math.max(0, invoice.amount - paid);
  const descPrefix = `${invoice.invoiceNumber} — ${invoice.partyName}`;
  const rawLines: NonNullable<JournalEntry['lineItems']> = [];

  if (invoice.invoiceType === 'sale') {
    if (paid > 0) {
      rawLines.push({
        accountCode: '10201',
        accountName: 'بانک‌ها و خزانه',
        description: `دریافت نقدی/بانکی ${descPrefix}`,
        partyName: invoice.partyName,
        debit: paid,
        credit: 0,
      });
    }
    if (unpaid > 0) {
      rawLines.push({
        accountCode: '10401',
        accountName: 'حساب‌های دریافتنی تجاری',
        description: `بدهکار نسیه فروش ${descPrefix}`,
        partyName: invoice.partyName,
        debit: unpaid,
        credit: 0,
      });
    }
    if (netSaleOrPurchase > 0) {
      rawLines.push({
        accountCode: '60101',
        accountName: 'درآمد فروش کالا و خدمات',
        description: `فروش خالص ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: netSaleOrPurchase,
      });
    }
    if (vat > 0) {
      rawLines.push({
        accountCode: '30401',
        accountName: 'مالیات بر ارزش افزوده فروش',
        description: `مالیات ارزش افزوده مودیان ${descPrefix}`,
        debit: 0,
        credit: vat,
      });
    }
    if (totalCogsIrr > 0) {
      rawLines.push({
        accountCode: '70101',
        accountName: 'بهای تمام‌شده کالای فروش‌رفته (COGS)',
        description: `شناسایی بهای تمام‌شده FIFO ${invoice.invoiceNumber}`,
        debit: totalCogsIrr,
        credit: 0,
      });
      rawLines.push({
        accountCode: '10501',
        accountName: 'موجودی کالا (FIFO)',
        description: `خروج موجودی انبار بابت ${invoice.invoiceNumber}`,
        debit: 0,
        credit: totalCogsIrr,
      });
    }
  } else if (invoice.invoiceType === 'purchase') {
    rawLines.push({
      accountCode: '10501',
      accountName: 'موجودی کالا (FIFO)',
      description: `ورود خرید کالا ${descPrefix}`,
      partyName: invoice.partyName,
      debit: netSaleOrPurchase,
      credit: 0,
    });
    if (vat > 0) {
      rawLines.push({
        accountCode: '10405',
        accountName: 'مالیات ارزش افزوده خرید (اعتبار مالیاتی)',
        description: `ارزش افزوده خرید ${descPrefix}`,
        debit: vat,
        credit: 0,
      });
    }
    if (paid > 0) {
      rawLines.push({
        accountCode: '10201',
        accountName: 'بانک‌ها و خزانه',
        description: `پرداخت وجه خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: paid,
      });
    }
    if (unpaid > 0) {
      rawLines.push({
        accountCode: '30101',
        accountName: 'حساب‌های پرداختنی تجاری',
        description: `بستانکاری تامین‌کننده ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: unpaid,
      });
    }
  } else if (invoice.invoiceType === 'sale_return') {
    rawLines.push({
      accountCode: '60102',
      accountName: 'برگشت از فروش و تخفیفات',
      description: `برگشت از فروش ${descPrefix}`,
      partyName: invoice.partyName,
      debit: netSaleOrPurchase,
      credit: 0,
    });
    if (vat > 0) {
      rawLines.push({
        accountCode: '30401',
        accountName: 'مالیات بر ارزش افزوده فروش',
        description: `برگشت مالیات ارزش افزوده ${descPrefix}`,
        debit: vat,
        credit: 0,
      });
    }
    if (paid > 0) {
      rawLines.push({
        accountCode: '10201',
        accountName: 'بانک‌ها و خزانه',
        description: `استرداد وجه مرجوعی فروش ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: paid,
      });
    }
    if (unpaid > 0) {
      rawLines.push({
        accountCode: '10401',
        accountName: 'حساب‌های دریافتنی تجاری',
        description: `کاهش مانده بدهی مشتری بابت مرجوعی ${descPrefix}`,
        partyName: invoice.partyName,
        debit: 0,
        credit: unpaid,
      });
    }
    if (totalCogsIrr > 0) {
      rawLines.push({
        accountCode: '10501',
        accountName: 'موجودی کالا (FIFO)',
        description: `بازگشت کالا به انبار ${invoice.invoiceNumber}`,
        debit: totalCogsIrr,
        credit: 0,
      });
      rawLines.push({
        accountCode: '70101',
        accountName: 'بهای تمام‌شده کالای فروش‌رفته (COGS)',
        description: `اصلاح بهای تمام‌شده بابت مرجوعی ${invoice.invoiceNumber}`,
        debit: 0,
        credit: totalCogsIrr,
      });
    }
  } else if (invoice.invoiceType === 'purchase_return') {
    if (unpaid > 0) {
      rawLines.push({
        accountCode: '30101',
        accountName: 'حساب‌های پرداختنی تجاری',
        description: `کاهش بدهی تامین‌کننده بابت برگشت از خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: unpaid,
        credit: 0,
      });
    }
    if (paid > 0) {
      rawLines.push({
        accountCode: '10201',
        accountName: 'بانک‌ها و خزانه',
        description: `دریافت وجه استرداد خرید ${descPrefix}`,
        partyName: invoice.partyName,
        debit: paid,
        credit: 0,
      });
    }
    rawLines.push({
      accountCode: '10501',
      accountName: 'موجودی کالا (FIFO)',
      description: `خروج مرجوعی خرید ${descPrefix}`,
      debit: 0,
      credit: netSaleOrPurchase,
    });
    if (vat > 0) {
      rawLines.push({
        accountCode: '10405',
        accountName: 'مالیات ارزش افزوده خرید',
        description: `برگشت اعتبار مالیاتی خرید ${descPrefix}`,
        debit: 0,
        credit: vat,
      });
    }
  } else if (invoice.invoiceType === 'waste') {
    const wasteCost = totalCogsIrr > 0 ? totalCogsIrr : invoice.amount;
    rawLines.push({
      accountCode: '70204',
      accountName: 'هزینه ضایعات و کسری انبار',
      description: `ثبت ضایعات ${descPrefix}`,
      debit: wasteCost,
      credit: 0,
    });
    rawLines.push({
      accountCode: '10501',
      accountName: 'موجودی کالا (FIFO)',
      description: `کسر ضایعات از موجودی ${invoice.invoiceNumber}`,
      debit: 0,
      credit: wasteCost,
    });
  }

  const { lines, total } = normalizeBalancedLines(rawLines);
  if (total <= 0 || lines.length === 0) return null;

  return {
    id: `j-inv-${invoice.id}-${Date.now()}`,
    docNumber,
    date: invoice.date || getTodayShamsi(),
    description: `سند اتوماتیک ${
      invoice.invoiceType === 'sale'
        ? 'فروش و بهای تمام‌شده FIFO'
        : invoice.invoiceType === 'purchase'
        ? 'خرید کالا'
        : invoice.invoiceType === 'sale_return'
        ? 'برگشت از فروش'
        : invoice.invoiceType === 'purchase_return'
        ? 'برگشت از خرید'
        : 'ضایعات انبار'
    } — ${descPrefix}`,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    partyName: invoice.partyName,
    costCenter: invoice.costCenter ?? (invoice.invoiceType === 'purchase' ? 'تامین و خرید' : 'فروش تهران'),
    voucherType: invoice.invoiceType === 'purchase' || invoice.invoiceType === 'purchase_return' ? 'خرید' : 'فروش',
    debit: total,
    credit: total,
    status: invoice.status === 'پیش‌نویس' ? 'پیش‌نویس' : 'قطعی',
    reference: invoice.invoiceNumber,
    lineItems: lines,
  };
}

export function buildInvoiceVoidReversalJournal(params: {
  invoice: InvoiceRecord;
  docNumber: string;
}): JournalEntry | null {
  const { invoice, docNumber } = params;
  if (invoice.invoiceType === 'proforma') return null;
  const amount = Math.max(0, invoice.amount);
  if (amount <= 0) return null;

  const isPurchase = invoice.invoiceType === 'purchase';
  const isPurchaseReturn = invoice.invoiceType === 'purchase_return';
  const isSaleReturn = invoice.invoiceType === 'sale_return';
  const desc = `سند معکوس ابطال فاکتور ${invoice.invoiceNumber} — ${invoice.partyName}`;
  const paid = Math.min(amount, Math.max(0, invoice.paidAmount));
  const unpaid = amount - paid;
  const net = Math.max(0, amount - Math.max(0, invoice.vatAmount));
  const vat = Math.max(0, invoice.vatAmount);
  const lines = isPurchase
    ? [
        ...(unpaid > 0 ? [{
          accountCode: '30101',
          accountName: 'حساب‌های پرداختنی تجاری',
          description: desc,
          partyName: invoice.partyName,
          debit: unpaid,
          credit: 0,
        }] : []),
        ...(paid > 0 ? [{
          accountCode: '10201',
          accountName: 'بانک‌ها و خزانه',
          description: desc,
          partyName: invoice.partyName,
          debit: paid,
          credit: 0,
        }] : []),
        ...(net > 0 ? [{
          accountCode: '10501',
          accountName: 'موجودی کالا (FIFO)',
          description: desc,
          debit: 0,
          credit: net,
        }] : []),
        ...(vat > 0 ? [{
          accountCode: '10405',
          accountName: 'مالیات ارزش افزوده خرید (اعتبار مالیاتی)',
          description: desc,
          debit: 0,
          credit: vat,
        }] : []),
      ]
    : isPurchaseReturn
      ? [
          ...(net > 0 ? [{
            accountCode: '10501',
            accountName: 'موجودی کالا (FIFO)',
            description: desc,
            debit: net,
            credit: 0,
          }] : []),
          ...(vat > 0 ? [{
            accountCode: '10405',
            accountName: 'مالیات ارزش افزوده خرید (اعتبار مالیاتی)',
            description: desc,
            debit: vat,
            credit: 0,
          }] : []),
          ...(unpaid > 0 ? [{
            accountCode: '30101',
            accountName: 'حساب‌های پرداختنی تجاری',
            description: desc,
            partyName: invoice.partyName,
            debit: 0,
            credit: unpaid,
          }] : []),
          ...(paid > 0 ? [{
            accountCode: '10201',
            accountName: 'بانک‌ها و خزانه',
            description: desc,
            partyName: invoice.partyName,
            debit: 0,
            credit: paid,
          }] : []),
        ]
      : isSaleReturn
        ? [
            {
              accountCode: '10401',
              accountName: 'حساب‌های دریافتنی تجاری',
              description: desc,
              partyName: invoice.partyName,
              debit: amount,
              credit: 0,
            },
            ...(net > 0 ? [{
              accountCode: '60102',
              accountName: 'برگشت از فروش و تخفیفات',
              description: desc,
              partyName: invoice.partyName,
              debit: 0,
              credit: net,
            }] : []),
            ...(vat > 0 ? [{
              accountCode: '30401',
              accountName: 'مالیات بر ارزش افزوده فروش',
              description: desc,
              debit: 0,
              credit: vat,
            }] : []),
          ]
        : [
            ...(net > 0 ? [{
              accountCode: '60101',
              accountName: 'درآمد فروش کالا و خدمات',
              description: desc,
              partyName: invoice.partyName,
              debit: net,
              credit: 0,
            }] : []),
            ...(vat > 0 ? [{
              accountCode: '30401',
              accountName: 'مالیات بر ارزش افزوده فروش',
              description: desc,
              debit: vat,
              credit: 0,
            }] : []),
            ...(paid > 0 ? [{
              accountCode: '10201',
              accountName: 'بانک‌ها و خزانه',
              description: desc,
              partyName: invoice.partyName,
              debit: 0,
              credit: paid,
            }] : []),
            ...(unpaid > 0 ? [{
              accountCode: '10401',
              accountName: 'حساب‌های دریافتنی تجاری',
              description: desc,
              partyName: invoice.partyName,
              debit: 0,
              credit: unpaid,
            }] : []),
          ];
  const { lines: balanced, total } = normalizeBalancedLines(lines);
  return {
    id: `j-void-${invoice.id}-${Date.now()}`,
    docNumber,
    date: getTodayShamsi(),
    description: desc,
    accountCode: balanced[0].accountCode,
    accountName: balanced[0].accountName,
    partyName: invoice.partyName,
    costCenter: invoice.costCenter ?? 'ستاد مرکزی',
    voucherType: isPurchase || isPurchaseReturn ? 'خرید' : 'فروش',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `VOID-${invoice.invoiceNumber}`,
    lineItems: balanced,
  };
}

export function buildInvoiceSettlementJournal(params: {
  invoice: InvoiceRecord;
  cashIrr: number;
  bankIrr: number;
  chequeIrr: number;
  docNumber: string;
}): JournalEntry | null {
  const { invoice, cashIrr, bankIrr, chequeIrr, docNumber } = params;
  const amounts = [cashIrr, bankIrr, chequeIrr];
  if (amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) return null;
  const sum = cashIrr + bankIrr + chequeIrr;
  if (!Number.isSafeInteger(sum) || sum <= 0 ||
      !Number.isSafeInteger(invoice.creditAmount) || sum > invoice.creditAmount) return null;

  // Sales and supplier returns receive funds; purchases and customer returns pay funds.
  // The control account must match the original invoice/return posting.
  const isIncoming = invoice.invoiceType === 'sale' || invoice.invoiceType === 'purchase_return';
  const isOutgoing = invoice.invoiceType === 'purchase' || invoice.invoiceType === 'sale_return';
  if (!isIncoming && !isOutgoing) return null;

  const desc = `تسویه فاکتور ${invoice.invoiceNumber} — ${invoice.partyName}`;
  const rawLines: NonNullable<JournalEntry['lineItems']> = [];
  const counterAccount = invoice.invoiceType === 'purchase' || invoice.invoiceType === 'purchase_return'
    ? { code: '30101', name: 'حساب‌های پرداختنی تجاری' }
    : { code: '10401', name: 'حساب‌های دریافتنی تجاری' };

  if (isIncoming) {
    if (cashIrr > 0) rawLines.push({
      accountCode: '10101', accountName: 'صندوق مرکزی',
      description: `دریافت نقدی ${desc}`, partyName: invoice.partyName, debit: cashIrr, credit: 0,
    });
    if (bankIrr > 0) rawLines.push({
      accountCode: '10201', accountName: 'بانک‌ها و خزانه',
      description: `دریافت کارتخوان/حواله ${desc}`, partyName: invoice.partyName, debit: bankIrr, credit: 0,
    });
    if (chequeIrr > 0) rawLines.push({
      accountCode: '10301', accountName: 'اسناد دریافتنی (چک صیادی)',
      description: `دریافت چک بابت ${desc}`, partyName: invoice.partyName, debit: chequeIrr, credit: 0,
    });
    rawLines.push({
      accountCode: counterAccount.code,
      accountName: counterAccount.name,
      description: desc,
      partyName: invoice.partyName,
      debit: 0,
      credit: sum,
    });
  } else {
    rawLines.push({
      accountCode: counterAccount.code,
      accountName: counterAccount.name,
      description: desc,
      partyName: invoice.partyName,
      debit: sum,
      credit: 0,
    });
    if (cashIrr > 0) rawLines.push({
      accountCode: '10101', accountName: 'صندوق مرکزی',
      description: `پرداخت نقدی ${desc}`, partyName: invoice.partyName, debit: 0, credit: cashIrr,
    });
    if (bankIrr > 0) rawLines.push({
      accountCode: '10201', accountName: 'بانک‌ها و خزانه',
      description: `پرداخت بانکی ${desc}`, partyName: invoice.partyName, debit: 0, credit: bankIrr,
    });
    if (chequeIrr > 0) rawLines.push({
      accountCode: '30201', accountName: 'اسناد پرداختنی (چک‌ها)',
      description: `صدور چک پرداختنی ${desc}`, partyName: invoice.partyName, debit: 0, credit: chequeIrr,
    });
  }

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-stl-${invoice.id}-${Date.now()}`,
    docNumber,
    date: getTodayShamsi(),
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    partyName: invoice.partyName,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: invoice.invoiceNumber,
    lineItems: lines,
  };
}

export function buildChequeLifecycleJournal(params: {
  cheque: ChequeItem;
  nextStatus: ChequeItem['status'];
  docNumber: string;
}): JournalEntry | null {
  const { cheque, nextStatus, docNumber } = params;
  const amt = Math.max(0, cheque.amount);
  if (amt <= 0) return null;

  let lines: NonNullable<JournalEntry['lineItems']> = [];
  let title = '';

  if (nextStatus === 'پاس شده') {
    if (cheque.type === 'دریافتنی') {
      title = `وصول و پاس شدن چک دریافتنی ${cheque.chequeNumber} — ${cheque.party}`;
      lines = [
        { accountCode: '10201', accountName: 'بانک‌ها و خزانه', description: title, partyName: cheque.party, debit: amt, credit: 0 },
        { accountCode: '10301', accountName: 'اسناد دریافتنی (چک صیادی)', description: title, partyName: cheque.party, debit: 0, credit: amt },
      ];
    } else {
      title = `پاس شدن چک پرداختنی ${cheque.chequeNumber} — ${cheque.party}`;
      lines = [
        { accountCode: '30201', accountName: 'اسناد پرداختنی (چک‌ها)', description: title, partyName: cheque.party, debit: amt, credit: 0 },
        { accountCode: '10201', accountName: 'بانک‌ها و خزانه', description: title, partyName: cheque.party, debit: 0, credit: amt },
      ];
    }
  } else if (nextStatus === 'برگشتی') {
    if (cheque.type === 'دریافتنی') {
      title = `برگشت چک دریافتنی ${cheque.chequeNumber} و انتقال به حساب بدهکاران — ${cheque.party}`;
      lines = [
        { accountCode: '10401', accountName: 'حساب‌های دریافتنی تجاری', description: title, partyName: cheque.party, debit: amt, credit: 0 },
        { accountCode: '10301', accountName: 'اسناد دریافتنی (چک صیادی)', description: title, partyName: cheque.party, debit: 0, credit: amt },
      ];
    } else {
      title = `برگشت چک پرداختنی ${cheque.chequeNumber} و بازگشت به بستانکاران — ${cheque.party}`;
      lines = [
        { accountCode: '30201', accountName: 'اسناد پرداختنی (چک‌ها)', description: title, partyName: cheque.party, debit: amt, credit: 0 },
        { accountCode: '30101', accountName: 'حساب‌های پرداختنی تجاری', description: title, partyName: cheque.party, debit: 0, credit: amt },
      ];
    }
  } else if (nextStatus === 'خرج شده' && cheque.type === 'دریافتنی') {
    title = `خرج / واگذاری چک دریافتنی ${cheque.chequeNumber} به بستانکاران — ${cheque.party}`;
    lines = [
      { accountCode: '30101', accountName: 'حساب‌های پرداختنی تجاری', description: title, partyName: cheque.party, debit: amt, credit: 0 },
      { accountCode: '10301', accountName: 'اسناد دریافتنی (چک صیادی)', description: title, partyName: cheque.party, debit: 0, credit: amt },
    ];
  } else {
    return null;
  }

  return {
    id: `j-chk-${cheque.id}-${Date.now()}`,
    docNumber,
    date: getTodayShamsi(),
    description: title,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    partyName: cheque.party,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: amt,
    credit: amt,
    status: 'قطعی',
    reference: cheque.chequeNumber,
    lineItems: lines,
  };
}

export function buildDepreciationJournal(params: {
  assets: FixedAsset[];
  docNumber: string;
  date?: string;
}): { journal: JournalEntry | null; monthlyByAssetId: Record<string, number> } {
  const { assets, docNumber, date } = params;
  const monthlyByAssetId: Record<string, number> = {};
  let totalDep = 0;

  for (const a of assets) {
    if (a.status !== 'فعال') continue;
    const remaining = Math.max(0, a.cost - a.accumulatedDepreciation);
    if (remaining <= 0) continue;
    const monthlyRaw =
      a.method === 'خط مستقیم'
        ? Math.round(a.cost / Math.max(1, a.usefulLifeYears * 12))
        : Math.round((remaining * 0.25) / 12);
    const inc = Math.min(remaining, Math.max(0, monthlyRaw));
    if (inc > 0) {
      monthlyByAssetId[a.id] = inc;
      totalDep += inc;
    }
  }

  if (totalDep <= 0) {
    return { journal: null, monthlyByAssetId };
  }

  const dStr = date || getTodayShamsi();
  const desc = `شناسایی استهلاک ماهانه دارایی‌های ثابت (${dStr})`;
  const lines = [
    { accountCode: '70402', accountName: 'هزینه استهلاک اموال و ماشین‌آلات', description: desc, debit: totalDep, credit: 0 },
    { accountCode: '20199', accountName: 'استهلاک انباشته دارایی‌های ثابت', description: desc, debit: 0, credit: totalDep },
  ];

  return {
    journal: {
      id: `j-dep-${Date.now()}`,
      docNumber,
      date: dStr,
      description: desc,
      accountCode: '70402',
      accountName: 'هزینه استهلاک اموال و ماشین‌آلات',
      costCenter: 'ستاد مرکزی',
      voucherType: 'استهلاک',
      debit: totalDep,
      credit: totalDep,
      status: 'قطعی',
      lineItems: lines,
    },
    monthlyByAssetId,
  };
}

export function buildLoanInstallmentJournal(params: {
  loan: BankLoanRecord;
  docNumber: string;
  date?: string;
}): JournalEntry {
  const { loan, docNumber, date } = params;
  const totalInst = Math.max(0, Math.round(loan.monthlyInstallmentIrr));
  const remainingCount = Math.max(1, loan.totalInstallments - loan.paidInstallments);
  const estRemainingPrincipal = Math.round(
    (loan.principalIrr * remainingCount) / Math.max(1, loan.totalInstallments)
  );
  const monthlyInterest = Math.min(
    Math.round(totalInst * 0.45),
    Math.round((estRemainingPrincipal * (loan.interestRatePct / 100)) / 12)
  );
  const principalPart = Math.max(0, totalInst - monthlyInterest);

  const desc = `پرداخت قسط ${loan.paidInstallments + 1} تسهیلات ${loan.bankName} (${loan.contractNumber})`;
  const rawLines = [
    ...(principalPart > 0
      ? [{ accountCode: '30301', accountName: 'تسهیلات مالی دریافتی', description: desc, debit: principalPart, credit: 0 }]
      : []),
    ...(monthlyInterest > 0
      ? [{ accountCode: '70405', accountName: 'هزینه سود و کارمزد تسهیلات', description: desc, debit: monthlyInterest, credit: 0 }]
      : []),
    { accountCode: '10201', accountName: 'بانک‌ها و خزانه', description: desc, debit: 0, credit: totalInst },
  ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-loan-${loan.id}-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: loan.contractNumber,
    lineItems: lines,
  };
}

export function buildPayrollRunJournal(params: {
  employees: EmployeeRecord[];
  docNumber: string;
  date?: string;
}): JournalEntry | null {
  const { employees, docNumber, date } = params;
  const activeEmps = employees.filter((e) => e.active);
  if (activeEmps.length === 0) return null;

  let totalEmployerExpense = 0;
  let totalNetPayable = 0;
  let totalTamin30 = 0;
  let totalIncomeTax = 0;

  for (const emp of activeEmps) {
    const gross =
      emp.baseMonthlySalaryIrr +
      emp.housingAllowanceIrr +
      emp.groceryBonusIrr +
      emp.childrenCount * 7_166_184;
    const empTamin7 = Math.round(gross * 0.07);
    const empEmployer23 = Math.round(gross * 0.23);
    const taxable = Math.max(0, gross - empTamin7);
    const taxExemptFloor = 120_000_000;
    const tax =
      taxable <= taxExemptFloor
        ? 0
        : taxable <= 180_000_000
        ? Math.round((taxable - taxExemptFloor) * 0.1)
        : Math.round(6_000_000 + (taxable - 180_000_000) * 0.15);
    const net = Math.max(0, gross - empTamin7 - tax);

    totalEmployerExpense += gross + empEmployer23;
    totalNetPayable += net;
    totalTamin30 += empTamin7 + empEmployer23;
    totalIncomeTax += tax;
  }

  const desc = `سند لیست حقوق و دستمزد ماهانه (${activeEmps.length} نفر پرسنل فعال)`;
  const rawLines = [
    {
      accountCode: '70301',
      accountName: 'هزینه حقوق، مزایا و بیمه ۲۳٪ کارفرما',
      description: desc,
      debit: totalEmployerExpense,
      credit: 0,
    },
    {
      accountCode: '30501',
      accountName: 'حقوق و دستمزد پرداختنی پرسنل',
      description: `خالص پرداختی پرسنل (${activeEmps.length} نفر)`,
      debit: 0,
      credit: totalNetPayable,
    },
    {
      accountCode: '30502',
      accountName: 'سازمان تامین اجتماعی پرداختنی (۳۰٪)',
      description: 'حق بیمه ۷٪ سهم کارگر + ۲۳٪ سهم کارفرما',
      debit: 0,
      credit: totalTamin30,
    },
    ...(totalIncomeTax > 0
      ? [
          {
            accountCode: '30503',
            accountName: 'مالیات حقوق پرداختنی (TTMS)',
            description: 'مالیات تکلیفی حقوق پرسنل',
            debit: 0,
            credit: totalIncomeTax,
          },
        ]
      : []),
  ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-pay-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: '70301',
    accountName: 'هزینه حقوق، مزایا و بیمه ۲۳٪ کارفرما',
    costCenter: 'ستاد مرکزی',
    voucherType: 'حقوق',
    debit: total,
    credit: total,
    status: 'قطعی',
    lineItems: lines,
  };
}

/* ============================================================================
 * 3. MOADIAN VALIDATION & BATCH TPIS-V2 PAYLOAD GENERATOR
 * ============================================================================ */

export interface MoadianValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  normalizedBuyerId: string;
}

export function validateMoadianInvoice(
  inv: InvoiceRecord,
  company: CompanySettings,
  party?: PartyRecord
): MoadianValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const sellerMemory = normalizeDigitsToAscii(company.moadianMemoryId || '').trim();
  const sellerEco = normalizeDigitsToAscii(company.economicCode || '').replace(/[^0-9]/g, '');
  if (!sellerMemory || sellerMemory.length < 4) {
    errors.push('شناسه یکتای حافظه مالیاتی فروشنده در تنظیمات شرکت ثبت نشده است.');
  }
  if (sellerEco.length < 10) {
    errors.push('کد اقتصادی / شناسه ملی فروشنده ناقص است.');
  }

  if (inv.invoiceType === 'proforma') {
    warnings.push('پیش‌فاکتور قابلیت ارسال مستقیم به سامانه مودیان ندارد و ابتدا باید به فاکتور فروش تبدیل شود.');
  }
  if (inv.amount <= 0) {
    errors.push('مبلغ کل صورتحساب باید بزرگ‌تر از صفر باشد.');
  }
  if (inv.items.length === 0) {
    errors.push('صورتحساب فاقد ردیف کالا/خدمات است.');
  }

  const buyerRawId = normalizeDigitsToAscii(
    inv.partyNationalId || party?.economicCode || party?.nationalId || ''
  ).replace(/[^0-9]/g, '');
  const mType = inv.moadianType ?? 'type1';

  if (mType === 'type1' && inv.moadianPattern !== '7_export') {
    if (buyerRawId.length !== 10 && buyerRawId.length !== 11 && buyerRawId.length !== 12 && buyerRawId.length !== 14) {
      errors.push('در صورتحساب نوع اول (B2B)، شناسه ملی ۱۰/۱۱ رقمی یا کد اقتصادی خریدار الزامی است.');
    }
  } else if (mType === 'type2' && buyerRawId.length === 0) {
    warnings.push('صورتحساب نوع دوم بدون کد ملی خریدار (فروش به مصرف‌کننده نهایی) ارسال می‌شود.');
  }

  if (inv.isCorrective && !inv.referenceTaxId) {
    errors.push('در صورتحساب اصلاحی یا ابطالی، شماره منحصر‌به‌فرد مالیاتی مرجع (irtaxid) الزامی است.');
  }

  return {
    valid: errors.length === 0 && inv.invoiceType !== 'proforma',
    errors,
    warnings,
    normalizedBuyerId: buyerRawId,
  };
}

export function buildMoadianBatchJson(
  invoices: InvoiceRecord[],
  company: CompanySettings,
  parties: PartyRecord[]
): {
  jsonText: string;
  validInvoices: InvoiceRecord[];
  rejected: { invoiceNumber: string; errors: string[] }[];
  taxIdByInvoiceId: Record<string, string>;
} {
  const validInvoices: InvoiceRecord[] = [];
  const rejected: { invoiceNumber: string; errors: string[] }[] = [];
  const taxIdByInvoiceId: Record<string, string> = {};

  const packets = [];
  for (let idx = 0; idx < invoices.length; idx += 1) {
    const inv = invoices[idx];
    const party = parties.find(
      (p) => p.code === inv.partyCode || p.name === inv.partyName
    );
    const check = validateMoadianInvoice(inv, company, party);
    if (!check.valid) {
      rejected.push({ invoiceNumber: inv.invoiceNumber, errors: check.errors });
      continue;
    }

    const memory = normalizeDigitsToAscii(company.moadianMemoryId || 'A14049').slice(0, 6).toUpperCase();
    const assignedTaxId =
      inv.moadianTaxId || `${memory}0409${String(100000 + idx).slice(-6)}${String(inv.id).slice(-4).toUpperCase()}`;
    taxIdByInvoiceId[inv.id] = assignedTaxId;
    validInvoices.push(inv);

    const netBeforeVat = Math.max(0, inv.subtotal - inv.discountAmount);
    const inty = inv.moadianType === 'type2' ? 2 : 1;
    const inp = Number((inv.moadianPattern ?? '1_sale').split('_')[0]) || 1;
    const ins = inv.status === 'ابطال‌شده' ? 3 : inv.isCorrective ? 2 : 1;

    packets.push({
      header: {
        taxid: assignedTaxId,
        indatim: Date.now() - idx * 60_000,
        indati2m: Date.now(),
        inty,
        inno: normalizeDigitsToAscii(inv.invoiceNumber).replace(/[^a-zA-Z0-9-]/g, ''),
        irtaxid: inv.referenceTaxId ?? null,
        inp,
        ins,
        tins: normalizeDigitsToAscii(company.economicCode).replace(/[^0-9]/g, ''),
        tinb: inty === 1 ? check.normalizedBuyerId : null,
        tprdis: inv.subtotal,
        tdis: inv.discountAmount,
        tadis: netBeforeVat,
        tvam: inv.vatAmount,
        todam: 0,
        tbill: inv.amount,
        setm: inv.creditAmount === 0 ? 1 : inv.paidAmount > 0 ? 3 : 2,
        cap: inv.paidAmount,
        insp: inv.creditAmount,
      },
      body: inv.items.map((it) => {
        const lineSub = Math.round(it.quantity * it.unitPrice);
        const lineDis = Math.round((lineSub * (it.discountPct || 0)) / 100);
        const lineNet = lineSub - lineDis;
        const lineVat = Math.round((lineNet * (it.vatPct ?? company.taxRate)) / 100);
        return {
          sstid: normalizeDigitsToAscii(it.sku).replace(/[^a-zA-Z0-9]/g, '').padEnd(13, '0').slice(0, 13),
          sstt: it.productName,
          am: it.quantity,
          mu: '164',
          fee: it.unitPrice,
          prdis: lineSub,
          dis: lineDis,
          adis: lineNet,
          vra: it.vatPct ?? company.taxRate,
          vam: lineVat,
          tsstam: it.lineTotal || lineNet + lineVat,
        };
      }),
    });
  }

  const envelope = {
    protocol: 'TPIS-V2-BATCH',
    generatedAt: new Date().toISOString(),
    taxpayerMemoryId: company.moadianMemoryId,
    count: packets.length,
    packets,
  };

  return {
    jsonText: JSON.stringify(envelope, null, 2),
    validInvoices,
    rejected,
    taxIdByInvoiceId,
  };
}

/* ============================================================================
 * 4. LIVE TRIAL BALANCE & REAL FISCAL YEAR CLOSING ENGINE
 * ============================================================================ */

const SEED_JOURNAL_ID_SET = new Set(INITIAL_JOURNAL_ENTRIES.map((j) => j.id));

function inferAccountGroup(code: string): TrialBalanceRow['group'] {
  const c = normalizeDigitsToAscii(code).trim();
  if (c.startsWith('1') || c.startsWith('2')) return 'دارایی';
  if (c.startsWith('3') || c.startsWith('4')) return 'بدهی';
  if (c.startsWith('5')) return 'سرمایه';
  if (c.startsWith('6')) return 'درآمد';
  return 'هزینه';
}

export function computeLiveTrialBalance(
  journals: JournalEntry[],
  options?: { includeDrafts?: boolean; dateFrom?: string; dateTo?: string }
): TrialBalanceRow[] {
  const includeDrafts = options?.includeDrafts ?? true;
  const dateFrom = options?.dateFrom ? normalizeDigitsToAscii(options.dateFrom).trim() : '';
  const dateTo = options?.dateTo ? normalizeDigitsToAscii(options.dateTo).trim() : '';
  const hasNarrowDateFilter =
    Boolean(dateFrom && dateFrom > '1404/01/01') ||
    Boolean(dateTo && dateTo < '1404/09/25');

  const map = new Map<string, TrialBalanceRow>();

  for (const row of INITIAL_TRIAL_BALANCE) {
    if (hasNarrowDateFilter) {
      map.set(row.code, {
        ...row,
        openingDebit: 0,
        openingCredit: 0,
        turnoverDebit: 0,
        turnoverCredit: 0,
        closingDebit: 0,
        closingCredit: 0,
      });
    } else {
      map.set(row.code, { ...row });
    }
  }

  const addDelta = (codeRaw: string, titleRaw: string, dr: number, cr: number) => {
    const code = normalizeDigitsToAscii(codeRaw || '10101').trim();
    const existing = map.get(code) ?? {
      code,
      title: titleRaw || `حساب ${code}`,
      group: inferAccountGroup(code),
      openingDebit: 0,
      openingCredit: 0,
      turnoverDebit: 0,
      turnoverCredit: 0,
      closingDebit: 0,
      closingCredit: 0,
    };
    existing.turnoverDebit += Math.round(dr);
    existing.turnoverCredit += Math.round(cr);
    map.set(code, existing);
  };

  for (const j of journals) {
    if (!hasNarrowDateFilter && SEED_JOURNAL_ID_SET.has(j.id)) continue;
    if (!includeDrafts && j.status === 'پیش‌نویس') continue;
    if ((dateFrom || dateTo) && !isDateInShamsiRange(j.date, dateFrom || undefined, dateTo || undefined)) {
      continue;
    }

    if (j.lineItems && j.lineItems.length > 0) {
      for (const line of j.lineItems) {
        addDelta(line.accountCode, line.accountName, line.debit, line.credit);
      }
    } else {
      addDelta(j.accountCode, j.accountName, j.debit, j.credit);
    }
  }

  const rows = Array.from(map.values()).map((r) => {
    const net =
      r.openingDebit + r.turnoverDebit - (r.openingCredit + r.turnoverCredit);
    return {
      ...r,
      closingDebit: net > 0 ? net : 0,
      closingCredit: net < 0 ? Math.abs(net) : 0,
    };
  });

  return rows.sort((a, b) => a.code.localeCompare(b.code, 'en'));
}

export interface FiscalClosingPreview {
  closingTempVoucher: JournalEntry;
  openingNextYearVoucher: JournalEntry;
  summary: {
    totalRevenueIrr: number;
    totalExpenseIrr: number;
    netIncomeIrr: number;
    tempAccountsClosed: number;
    permanentAccountsCarried: number;
  };
}

export function computeFiscalYearClosing(params: {
  journals: JournalEntry[];
  company: CompanySettings;
  nextFiscalYear: string;
  closingDocNumber: string;
  openingDocNumber: string;
}): FiscalClosingPreview {
  const { journals, company, nextFiscalYear, closingDocNumber, openingDocNumber } = params;
  const trial = computeLiveTrialBalance(journals, { includeDrafts: false });

  const closingLines: NonNullable<JournalEntry['lineItems']> = [];
  let totalRevenueIrr = 0;
  let totalExpenseIrr = 0;
  let tempAccountsClosed = 0;

  for (const row of trial) {
    const isTemp = row.group === 'درآمد' || row.group === 'هزینه' || row.code.startsWith('6') || row.code.startsWith('7');
    if (!isTemp) continue;

    if (row.closingCredit > 0) {
      // Zero credit-balance revenue/gain accounts with a debit
      closingLines.push({
        accountCode: row.code,
        accountName: row.title,
        description: `بستن حساب موقت سال ${company.fiscalYear}`,
        debit: row.closingCredit,
        credit: 0,
      });
      totalRevenueIrr += row.closingCredit;
      tempAccountsClosed += 1;
    } else if (row.closingDebit > 0) {
      // Zero debit-balance expense/COGS/contra-revenue accounts with a credit
      closingLines.push({
        accountCode: row.code,
        accountName: row.title,
        description: `بستن حساب موقت سال ${company.fiscalYear}`,
        debit: 0,
        credit: row.closingDebit,
      });
      totalExpenseIrr += row.closingDebit;
      tempAccountsClosed += 1;
    }
  }

  const netIncomeIrr = totalRevenueIrr - totalExpenseIrr;
  if (netIncomeIrr > 0) {
    closingLines.push({
      accountCode: '50102',
      accountName: 'سود و زیان انباشته دوره جاری',
      description: `انتقال سود خالص سال ${company.fiscalYear} به سود انباشته`,
      debit: 0,
      credit: netIncomeIrr,
    });
  } else if (netIncomeIrr < 0) {
    closingLines.push({
      accountCode: '50102',
      accountName: 'سود و زیان انباشته دوره جاری',
      description: `انتقال زیان خالص سال ${company.fiscalYear} به سود انباشته`,
      debit: Math.abs(netIncomeIrr),
      credit: 0,
    });
  }

  const { lines: balancedCloseLines, total: closeTotal } = normalizeBalancedLines(closingLines);
  const closingTempVoucher: JournalEntry = {
    id: `j-close-${Date.now()}`,
    docNumber: closingDocNumber,
    date: `${company.fiscalYear}/12/29`,
    description: `سند بستن حساب‌های موقت سال مالی ${company.fiscalYear} و انتقال سود/زیان به ۵۰۱۰۲`,
    accountCode: balancedCloseLines[0]?.accountCode ?? '50102',
    accountName: balancedCloseLines[0]?.accountName ?? 'سود و زیان انباشته دوره جاری',
    costCenter: 'ستاد مرکزی',
    voucherType: 'عمومی',
    debit: closeTotal,
    credit: closeTotal,
    status: 'قطعی',
    reference: `CLOSE-${company.fiscalYear}`,
    lineItems: balancedCloseLines,
  };

  // Opening voucher for next fiscal year carries forward all permanent accounts (1*-5*) + closed netIncome into 50102
  const openingLines: NonNullable<JournalEntry['lineItems']> = [];
  for (const row of trial) {
    const isPerm = row.group === 'دارایی' || row.group === 'بدهی' || row.group === 'سرمایه';
    if (!isPerm) continue;
    if (row.closingDebit > 0) {
      openingLines.push({
        accountCode: row.code,
        accountName: row.title,
        description: `نقل مانده بدهکار به سال ${nextFiscalYear}`,
        debit: row.closingDebit,
        credit: 0,
      });
    } else if (row.closingCredit > 0) {
      openingLines.push({
        accountCode: row.code,
        accountName: row.title,
        description: `نقل مانده بستانکار به سال ${nextFiscalYear}`,
        debit: 0,
        credit: row.closingCredit,
      });
    }
  }

  if (netIncomeIrr !== 0) {
    const existing50102 = openingLines.find((l) => l.accountCode === '50102');
    if (existing50102) {
      const signed = existing50102.credit - existing50102.debit + netIncomeIrr;
      existing50102.debit = signed < 0 ? Math.abs(signed) : 0;
      existing50102.credit = signed > 0 ? signed : 0;
    } else {
      openingLines.push({
        accountCode: '50102',
        accountName: 'سود و زیان انباشته دوره جاری',
        description: `سود/زیان انتقالی از سال ${company.fiscalYear}`,
        debit: netIncomeIrr < 0 ? Math.abs(netIncomeIrr) : 0,
        credit: netIncomeIrr > 0 ? netIncomeIrr : 0,
      });
    }
  }

  const { lines: balancedOpenLines, total: openTotal } = normalizeBalancedLines(openingLines);
  const openingNextYearVoucher: JournalEntry = {
    id: `j-open-${Date.now() + 1}`,
    docNumber: openingDocNumber,
    date: `${nextFiscalYear}/01/01`,
    description: `سند افتتاحیه سال مالی ${nextFiscalYear} (نقل تراز حساب‌های دائمی و سود انباشته)`,
    accountCode: balancedOpenLines[0]?.accountCode ?? '10101',
    accountName: balancedOpenLines[0]?.accountName ?? 'صندوق مرکزی',
    costCenter: 'ستاد مرکزی',
    voucherType: 'عمومی',
    debit: openTotal,
    credit: openTotal,
    status: 'قطعی',
    reference: `OPEN-${nextFiscalYear}`,
    lineItems: balancedOpenLines,
  };

  return {
    closingTempVoucher,
    openingNextYearVoucher,
    summary: {
      totalRevenueIrr,
      totalExpenseIrr,
      netIncomeIrr,
      tempAccountsClosed,
      permanentAccountsCarried: balancedOpenLines.length,
    },
  };
}

/* ============================================================================
 * 5. MANUAL WAREHOUSE / STOCKTAKE FIFO ENGINE & VARIANCE AUTO-JOURNALS
 * ============================================================================ */

export interface FifoReturnAllocation {
  layerId: string;
  qty: number;
  unitCost: number;
  warehouse: string;
}

export function restoreFifoReturnAllocations(params: {
  fifoLayers: FifoCostLayer[];
  sku: string;
  warehouse: string;
  originalAllocations: FifoReturnAllocation[];
  priorReturnAllocations?: FifoReturnAllocation[];
  qty: number;
}): { nextFifoLayers: FifoCostLayer[]; returnAllocations: FifoReturnAllocation[] } {
  const { fifoLayers, sku, warehouse, originalAllocations, priorReturnAllocations = [], qty } = params;
  if (typeof sku !== 'string' || !sku.trim() || typeof warehouse !== 'string' || !warehouse.trim() ||
      !Number.isFinite(qty) || qty <= 0) {
    throw new Error('مقدار یا مشخصات کالای مرجوعی معتبر نیست.');
  }
  if (!Array.isArray(fifoLayers) || !Array.isArray(originalAllocations) ||
      !Array.isArray(priorReturnAllocations)) {
    throw new Error('ساختار اطلاعات FIFO برای مرجوعی معتبر نیست.');
  }
  if (!originalAllocations.length) throw new Error('سابقه تخصیص FIFO برای حواله اصلی موجود نیست.');

  const originalByLayer = new Map<string, FifoReturnAllocation>();
  for (const allocation of originalAllocations) {
    if (!allocation || typeof allocation !== 'object' ||
        typeof allocation.layerId !== 'string' || !allocation.layerId.trim() ||
        !Number.isFinite(allocation.qty) || allocation.qty <= 0 ||
        !Number.isFinite(allocation.unitCost) || allocation.unitCost < 0 ||
        typeof allocation.warehouse !== 'string' || !allocation.warehouse.trim()) {
      throw new Error('تخصیص FIFO حواله اصلی نامعتبر است.');
    }
    const previous = originalByLayer.get(allocation.layerId);
    if (previous && (previous.unitCost !== allocation.unitCost || previous.warehouse !== allocation.warehouse)) {
      throw new Error('اطلاعات تخصیص یک لایه FIFO با هم سازگار نیست.');
    }
    originalByLayer.set(allocation.layerId, {
      ...allocation,
      qty: allocation.qty + (previous?.qty ?? 0),
    });
  }

  const returnedByLayer = new Map<string, number>();
  for (const allocation of priorReturnAllocations) {
    if (!allocation || typeof allocation !== 'object' ||
        typeof allocation.layerId !== 'string' || !allocation.layerId.trim() ||
        !Number.isFinite(allocation.qty) || allocation.qty <= 0 ||
        !Number.isFinite(allocation.unitCost) || typeof allocation.warehouse !== 'string') {
      throw new Error('سابقه مرجوعی قبلی ساختار معتبری ندارد.');
    }
    const original = originalByLayer.get(allocation.layerId);
    if (!original || !Number.isFinite(allocation.qty) || allocation.qty <= 0 ||
        !Number.isFinite(allocation.unitCost) || allocation.unitCost !== original.unitCost ||
        allocation.warehouse !== original.warehouse) {
      throw new Error('سابقه مرجوعی قبلی با تخصیص FIFO حواله اصلی سازگار نیست.');
    }
    returnedByLayer.set(allocation.layerId, (returnedByLayer.get(allocation.layerId) ?? 0) + allocation.qty);
  }

  const layersById = new Map<string, FifoCostLayer>();
  for (const layer of fifoLayers) {
    if (!layer || typeof layer !== 'object' || typeof layer.id !== 'string' ||
        !layer.id.trim() || layersById.has(layer.id)) {
      throw new Error('شناسه لایه‌های FIFO خالی یا تکراری است؛ مرجوعی متوقف شد.');
    }
    layersById.set(layer.id, layer);
  }
  const pending = [...originalByLayer.values()].map((allocation) => {
    const layer = layersById.get(allocation.layerId);
    if (!layer || layer.sku !== sku || layer.unitCost !== allocation.unitCost ||
        layer.warehouse !== allocation.warehouse || allocation.warehouse !== warehouse ||
        !Number.isFinite(layer.remainingQty) || layer.remainingQty < 0) {
      throw new Error('لایه FIFO اصلی حذف شده یا بهای تمام‌شده/انبار آن تغییر کرده است.');
    }
    const returned = returnedByLayer.get(allocation.layerId) ?? 0;
    if (returned > allocation.qty + 1e-8) throw new Error('مقدار مرجوعی قبلی از مقدار حواله اصلی بیشتر است.');
    return { allocation, remaining: Math.max(0, allocation.qty - returned) };
  });

  const available = pending.reduce((sum, entry) => sum + entry.remaining, 0);
  if (qty > available + 1e-8) throw new Error('مقدار مرجوعی از مانده حواله اصلی بیشتر است.');

  let toRestore = qty;
  const returnAllocations: FifoReturnAllocation[] = [];
  const restoreByLayer = new Map<string, number>();
  for (const entry of pending) {
    if (toRestore <= 1e-8) break;
    const take = Math.min(entry.remaining, toRestore);
    if (take <= 0) continue;
    returnAllocations.push({ ...entry.allocation, qty: take });
    restoreByLayer.set(entry.allocation.layerId, take);
    toRestore -= take;
  }
  if (toRestore > 1e-8) throw new Error('تخصیص مقدار مرجوعی کامل نشد.');

  return {
    nextFifoLayers: fifoLayers.map((layer) => {
      const restoreQty = restoreByLayer.get(layer.id) ?? 0;
      return restoreQty > 0 ? { ...layer, remainingQty: layer.remainingQty + restoreQty } : layer;
    }),
    returnAllocations,
  };
}

export interface ManualMovementFifoResult {
  updatedItem: InventoryItem;
  nextFifoLayers: FifoCostLayer[];
  movement: WarehouseMovement;
  totalValueDeltaIrr: number;
  fifoAllocations: { layerId: string; qty: number; unitCost: number; warehouse: string }[];
}

export function applyManualInventoryMovementAndFifo(params: {
  item: InventoryItem;
  type: 'ورود' | 'خروج' | 'انتقال';
  qty: number;
  cartons?: number;
  bobbins?: number;
  targetWarehouse?: string;
  unitCost: number;
  referenceDoc: string;
  date?: string;
  fifoLayers: FifoCostLayer[];
}): ManualMovementFifoResult {
  const {
    item,
    type,
    qty,
    cartons,
    bobbins,
    targetWarehouse,
    unitCost,
    referenceDoc,
    date,
    fifoLayers,
  } = params;
  const moveDate = date || getTodayShamsi();
  const cleanQty = Math.max(0, Number(qty) || 0);
  const cleanCost = Math.max(0, Math.round(Number(unitCost) || item.fifoUnitCost || 0));
  if (type === 'انتقال') {
    const destination = targetWarehouse?.trim() ?? '';
    const sourceLayers = fifoLayers.filter((layer) => layer.sku === item.sku && layer.remainingQty > 0);
    const sourceQty = sourceLayers.reduce((sum, layer) => sum + layer.remainingQty, 0);
    if (!destination || destination === item.warehouse.trim()) {
      throw new Error('انبار مقصد انتقال باید معتبر و متفاوت از انبار مبدأ باشد.');
    }
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(item.qtyOnHand) || item.qtyOnHand <= 0) {
      throw new Error('انتقال موجودی صفر یا مقدار نامعتبر امکان‌پذیر نیست.');
    }
    if (Math.abs(cleanQty - item.qtyOnHand) > 1e-8 ||
        Math.abs(sourceQty - item.qtyOnHand) > 1e-8 ||
        sourceLayers.some((layer) => layer.warehouse !== item.warehouse)) {
      throw new Error('انتقال فقط زمانی مجاز است که کل موجودی کالا و تمام لایه‌های FIFO در انبار مبدأ یکسان و سازگار باشند.');
    }
  }
  const nextLayers = fifoLayers.map((l) => ({ ...l }));
  let totalValueDeltaIrr = Math.round(cleanQty * cleanCost);
  let effectiveUnitCost = cleanCost;
  const fifoAllocations: { layerId: string; qty: number; unitCost: number; warehouse: string }[] = [];

  if (type === 'ورود') {
    nextLayers.push({
      id: `fifo-wh-${item.sku}-${crypto.randomUUID()}`,
      sku: item.sku,
      productName: item.name,
      warehouse: item.warehouse,
      date: moveDate,
      lotNumber: item.lotNumber || `LOT-${String(Date.now()).slice(-4)}`,
      initialQty: cleanQty,
      remainingQty: cleanQty,
      unitCost: cleanCost,
      sourceDoc: referenceDoc,
    });
  } else if (type === 'خروج') {
    let remToDeduct = cleanQty;
    let cogsIrr = 0;
    const skuLayers = nextLayers
      .filter((l) => l.sku === item.sku && l.remainingQty > 0)
      .sort((a, b) =>
        normalizeDigitsToAscii(a.date).localeCompare(normalizeDigitsToAscii(b.date), 'en')
      );
    for (const layer of skuLayers) {
      if (remToDeduct <= 0) break;
      const take = Math.min(layer.remainingQty, remToDeduct);
      if (take > 0) {
        fifoAllocations.push({
          layerId: layer.id,
          qty: take,
          unitCost: layer.unitCost,
          warehouse: layer.warehouse,
        });
      }
      layer.remainingQty -= take;
      remToDeduct -= take;
      cogsIrr += take * layer.unitCost;
    }
    if (remToDeduct > 0) {
      cogsIrr += remToDeduct * (item.fifoUnitCost || cleanCost);
    }
    totalValueDeltaIrr = Math.round(cogsIrr);
    effectiveUnitCost = Math.round(totalValueDeltaIrr / Math.max(1, cleanQty));
  } else if (type === 'انتقال' && targetWarehouse) {
    for (const layer of nextLayers) {
      if (layer.sku === item.sku && layer.remainingQty > 0) {
        layer.warehouse = targetWarehouse;
      }
    }
    totalValueDeltaIrr = 0;
  }

  const nextQty =
    type === 'ورود'
      ? item.qtyOnHand + cleanQty
      : type === 'خروج'
      ? Math.max(0, item.qtyOnHand - cleanQty)
      : item.qtyOnHand;

  const remainingSkuLayers = nextLayers.filter(
    (l) => l.sku === item.sku && l.remainingQty > 0
  );
  const nextTotalValue =
    nextQty === 0
      ? 0
      : remainingSkuLayers.length > 0
      ? Math.round(
          remainingSkuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
        )
      : Math.round(nextQty * (type === 'ورود' ? cleanCost : item.fifoUnitCost));
  const nextFifoUnitCost =
    remainingSkuLayers.length > 0
      ? remainingSkuLayers[0].unitCost
      : type === 'ورود'
      ? cleanCost
      : item.fifoUnitCost;

  const cartonDelta = cartons ?? 0;
  const bobbinDelta = bobbins ?? 0;

  const updatedItem: InventoryItem = {
    ...item,
    qtyOnHand: nextQty,
    warehouse: type === 'انتقال' && targetWarehouse ? targetWarehouse : item.warehouse,
    cartonCount:
      cartons !== undefined
        ? type === 'ورود'
          ? item.cartonCount + cartonDelta
          : type === 'خروج'
          ? Math.max(0, item.cartonCount - cartonDelta)
          : item.cartonCount
        : item.cartonCount,
    bobbinCount:
      bobbins !== undefined
        ? type === 'ورود'
          ? (item.bobbinCount ?? 0) + bobbinDelta
          : type === 'خروج'
          ? Math.max(0, (item.bobbinCount ?? 0) - bobbinDelta)
          : item.bobbinCount
        : item.bobbinCount,
    fifoUnitCost: nextFifoUnitCost,
    totalValue: nextTotalValue,
    lastBatchDate: moveDate,
  };

  const movement: WarehouseMovement = {
    id: `m-wh-${crypto.randomUUID()}`,
    date: moveDate,
    type,
    sku: item.sku,
    itemName: item.name,
    qty: cleanQty,
    unitCost: effectiveUnitCost,
    referenceDoc,
    warehouse:
      type === 'انتقال' && targetWarehouse
        ? `${item.warehouse} ← ${targetWarehouse}`
        : item.warehouse,
  };

  return {
    updatedItem,
    nextFifoLayers: nextLayers,
    movement,
    totalValueDeltaIrr,
    fifoAllocations,
  };
}

export function buildInventoryVarianceJournal(params: {
  item: InventoryItem;
  direction: 'surplus' | 'shortage';
  qty: number;
  totalValueIrr: number;
  docNumber: string;
  referenceDoc: string;
  date?: string;
}): JournalEntry | null {
  const { item, direction, qty, totalValueIrr, docNumber, referenceDoc, date } = params;
  const amt = Math.round(totalValueIrr);
  if (amt <= 0 || qty <= 0) return null;

  const dStr = date || getTodayShamsi();
  const isSurplus = direction === 'surplus';
  const desc = isSurplus
    ? `تعدیل اضافی انبارگردانی فیزیکی — ${item.name} (${toPersianDigits(qty)} ${item.unit})`
    : `ثبت کسری و ضایعات انبارگردانی فیزیکی — ${item.name} (${toPersianDigits(qty)} ${item.unit})`;

  const rawLines = isSurplus
    ? [
        {
          accountCode: '10501',
          accountName: 'موجودی کالا (FIFO)',
          description: desc,
          debit: amt,
          credit: 0,
        },
        {
          accountCode: '60209',
          accountName: 'سایر درآمدهای عملیاتی — اضافات انبار',
          description: desc,
          debit: 0,
          credit: amt,
        },
      ]
    : [
        {
          accountCode: '70204',
          accountName: 'هزینه ضایعات و کسری انبار',
          description: desc,
          debit: amt,
          credit: 0,
        },
        {
          accountCode: '10501',
          accountName: 'موجودی کالا (FIFO)',
          description: desc,
          debit: 0,
          credit: amt,
        },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-stk-${item.id}-${Date.now()}`,
    docNumber,
    date: dStr,
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    costCenter: item.warehouse,
    voucherType: 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: referenceDoc,
    lineItems: lines,
  };
}

export function buildReversalJournalEntry(params: {
  original: JournalEntry;
  docNumber: string;
  date?: string;
  reason?: string;
}): JournalEntry {
  const { original, docNumber, date, reason } = params;
  const sourceLines =
    original.lineItems && original.lineItems.length > 0
      ? original.lineItems
      : [
          {
            accountCode: original.accountCode,
            accountName: original.accountName,
            description: original.description,
            partyName: original.partyName,
            debit: original.debit,
            credit: original.credit,
          },
        ];

  const reversedRaw = sourceLines.map((l) => ({
    accountCode: l.accountCode,
    accountName: l.accountName,
    description: `برگشت عطف ${original.docNumber}: ${l.description}`,
    partyName: l.partyName,
    debit: l.credit,
    credit: l.debit,
  }));

  const { lines, total } = normalizeBalancedLines(reversedRaw);
  const firstAcc = lines[0] ?? {
    accountCode: original.accountCode,
    accountName: original.accountName,
  };

  return {
    id: `j-rev-${original.id}-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: `سند معکوس / برگشتی عطف به ${original.docNumber}${reason ? ` — ${reason}` : ` — ${original.description}`}`,
    accountCode: firstAcc.accountCode,
    accountName: firstAcc.accountName,
    partyName: original.partyName,
    costCenter: original.costCenter ?? 'ستاد مرکزی',
    voucherType: original.voucherType ?? 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `REV-${original.docNumber}`,
    lineItems: lines,
  };
}

/* ============================================================================
 * 6. LIVE OVERVIEW KPI, SPARKLINE, LEDGER HEALTH & JALALI DUE-DATE HEATMAP
 * ============================================================================ */

export interface LiveCashflowModeMetric {
  id: 'inflow' | 'outflow' | 'net';
  label: string;
  valueIrr: number;
  delta: string;
  tone: string;
  path: string;
  area: string;
  cx: number;
  cy: number;
}

export interface LiveLiquidityDayPoint {
  day: string;
  short: string;
  amountIrr: number;
  heightClass: string;
  tone: string;
}

export interface LiveMatrixGroup {
  code: string;
  title: string;
  cells: number[];
}

export interface LiveDueDateHeatmapItem {
  id: string;
  kind: 'cheque' | 'invoice';
  direction: 'receivable' | 'payable';
  title: string;
  partyName: string;
  amountIrr: number;
  dueDate: string;
  status: string;
  targetTab: NavTab;
}

export interface LiveDueDateHeatmapDay {
  day: number;
  dateStr: string;
  receivableIrr: number;
  payableIrr: number;
  netIrr: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  items: LiveDueDateHeatmapItem[];
}

export interface LiveOverviewMetrics {
  totalJournalsCount: number;
  postedJournalsCount: number;
  draftJournalsCount: number;
  invoicesCount: number;
  openReceivablesIrr: number;
  openPayablesIrr: number;
  bankReconcilePct: number;
  reconciledBankCount: number;
  totalBankCount: number;
  activeBankAccountsCount: number;
  totalTrialDebitIrr: number;
  totalTrialCreditIrr: number;
  isTrialBalanced: boolean;
  cashflowModes: LiveCashflowModeMetric[];
  liquidity7Days: LiveLiquidityDayPoint[];
  sixMonthTurnover: { month: string; debitM: number; creditM: number }[];
  ledgerCards: LedgerStatus[];
  matrixGroups: LiveMatrixGroup[];
  hotspots: {
    fifoQty: number;
    fifoValueIrr: number;
    lowStockCount: number;
    fxCustomsCount: number;
    customsQty: number;
    activeAssetsCount: number;
    nearDueChequesCount: number;
  };
  dueDateHeatmap: {
    yearMonth: string;
    monthTitle: string;
    totalReceivableIrr: number;
    totalPayableIrr: number;
    days: LiveDueDateHeatmapDay[];
  };
}

function buildSparklineGeometry(values: number[]): {
  path: string;
  area: string;
  cx: number;
  cy: number;
} {
  const pts = values.length >= 2 ? values : [0, 1];
  const minVal = Math.min(...pts);
  const maxVal = Math.max(...pts);
  const span = Math.max(1, maxVal - minVal);
  const xs = pts.map((_, idx) => Math.round(2 + (idx / (pts.length - 1)) * 39));
  const ys = pts.map((v) => Math.round(19 - ((v - minVal) / span) * 14));
  const path = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x} ${ys[i]}`).join('');
  const area = `${path}V22H${xs[0]}V${ys[0]}Z`;
  return { path, area, cx: xs[xs.length - 1], cy: ys[ys.length - 1] };
}

const SHAMSI_MONTH_NAMES: Record<number, string> = {
  1: 'فروردین',
  2: 'اردیبهشت',
  3: 'خرداد',
  4: 'تیر',
  5: 'مرداد',
  6: 'شهریور',
  7: 'مهر',
  8: 'آبان',
  9: 'آذر',
  10: 'دی',
  11: 'بهمن',
  12: 'اسفند',
};

function parseShamsiParts(dateStr: string): { year: number; month: number; day: number } {
  const norm = normalizeDigitsToAscii(dateStr).trim();
  const [y, m, d] = norm.split('/').map((n) => parseInt(n, 10));
  return {
    year: Number.isFinite(y) && y > 1300 ? y : 1404,
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 9,
    day: Number.isFinite(d) && d >= 1 && d <= 31 ? d : 1,
  };
}

export function computeOverviewMetrics(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  bankTxs: BankTransaction[];
  inventory: InventoryItem[];
  assets: FixedAsset[];
  currencyUnit?: CurrencyUnit;
  targetHeatmapYearMonth?: string;
}): LiveOverviewMetrics {
  const {
    journals,
    invoices,
    cheques,
    bankTxs,
    inventory,
    assets,
    currencyUnit = 'IRR',
    targetHeatmapYearMonth,
  } = params;

  const postedJournalsCount = journals.filter((j) => j.status === 'قطعی').length;
  const draftJournalsCount = journals.filter((j) => j.status === 'پیش‌نویس').length;

  const trialRows = computeLiveTrialBalance(journals, { includeDrafts: true });
  const totalTrialDebitIrr = trialRows.reduce((s, r) => s + r.closingDebit, 0);
  const totalTrialCreditIrr = trialRows.reduce((s, r) => s + r.closingCredit, 0);
  const isTrialBalanced = Math.abs(totalTrialDebitIrr - totalTrialCreditIrr) <= 100;

  // Bank reconciliation metrics
  const totalBankCount = bankTxs.length;
  const reconciledBankCount = bankTxs.filter((b) => b.reconciled).length;
  const bankReconcilePct =
    totalBankCount > 0 ? Math.round((reconciledBankCount / totalBankCount) * 100) : 100;
  const activeBankAccountsCount = Math.max(
    1,
    new Set(bankTxs.map((b) => b.bankName.split('—')[0].trim())).size
  );

  // Open AR & AP from invoices + active cheques
  let openReceivablesIrr = 0;
  let openPayablesIrr = 0;
  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.invoiceType === 'proforma') continue;
    if (inv.invoiceType === 'sale' || inv.invoiceType === 'purchase_return') {
      openReceivablesIrr += Math.max(0, inv.creditAmount);
    } else if (inv.invoiceType === 'purchase' || inv.invoiceType === 'sale_return') {
      openPayablesIrr += Math.max(0, inv.creditAmount);
    }
  }

  // Cashflow calculations (bank inflows/outflows + passed cheques + settled cash invoices)
  const bankInflow = bankTxs
    .filter((b) => b.type === 'واریز')
    .reduce((s, b) => s + b.amount, 0);
  const bankOutflow = bankTxs
    .filter((b) => b.type === 'برداشت')
    .reduce((s, b) => s + b.amount, 0);
  const clearedChequeIn = cheques
    .filter((c) => c.type === 'دریافتنی' && c.status === 'پاس شده')
    .reduce((s, c) => s + c.amount, 0);
  const clearedChequeOut = cheques
    .filter((c) => c.type === 'پرداختنی' && c.status === 'پاس شده')
    .reduce((s, c) => s + c.amount, 0);

  const inflowIrr = bankInflow + clearedChequeIn;
  const outflowIrr = bankOutflow + clearedChequeOut;
  const netIrr = inflowIrr - outflowIrr;

  // Build 5 chronological buckets for sparkline paths from bankTxs & cleared cheques
  const inflowSeries = [0, 0, 0, 0, 0];
  const outflowSeries = [0, 0, 0, 0, 0];
  for (const b of bankTxs) {
    const p = parseShamsiParts(b.date);
    const slot = p.day % 5;
    if (b.type === 'واریز') inflowSeries[slot] += b.amount;
    else outflowSeries[slot] += b.amount;
  }
  for (const inv of invoices) {
    if (inv.paidAmount > 0 && inv.status !== 'ابطال‌شده') {
      const p = parseShamsiParts(inv.date);
      const slot = p.day % 5;
      if (inv.invoiceType === 'sale') inflowSeries[slot] += inv.paidAmount * 0.25;
      else if (inv.invoiceType === 'purchase') outflowSeries[slot] += inv.paidAmount * 0.25;
    }
  }
  const netSeries = inflowSeries.map((v, idx) => v - outflowSeries[idx]);

  const inGeo = buildSparklineGeometry(inflowSeries);
  const outGeo = buildSparklineGeometry(outflowSeries);
  const netGeo = buildSparklineGeometry(netSeries);

  const cashflowModes: LiveCashflowModeMetric[] = [
    {
      id: 'inflow',
      label: 'ورودی نقدی',
      valueIrr: inflowIrr,
      delta: `${toPersianDigits(bankTxs.filter((b) => b.type === 'واریز').length + cheques.filter((c) => c.type === 'دریافتنی' && c.status === 'پاس شده').length)} تراکنش واریزی/وصولی`,
      tone: 'text-on-success-container dark:text-emerald-300',
      ...inGeo,
    },
    {
      id: 'outflow',
      label: 'خروجی نقدی',
      valueIrr: outflowIrr,
      delta: `${toPersianDigits(bankTxs.filter((b) => b.type === 'برداشت').length + cheques.filter((c) => c.type === 'پرداختنی' && c.status === 'پاس شده').length)} فقره پرداخت و کارمزد`,
      tone: 'text-light-primary dark:text-dark-primary',
      ...outGeo,
    },
    {
      id: 'net',
      label: 'خالص نقدینگی',
      valueIrr: netIrr,
      delta: netIrr >= 0 ? 'تراز جریان نقد مثبت و پایدار' : 'هشدار کسری جریان نقد',
      tone: 'text-light-tertiary dark:text-dark-tertiary',
      ...netGeo,
    },
  ];

  // 7-day liquidity series from invoices, cheques & bank transactions
  const weekdayMeta = [
    { day: 'شنبه', short: 'ش' },
    { day: 'یکشنبه', short: 'ی' },
    { day: 'دوشنبه', short: 'د' },
    { day: 'سه‌شنبه', short: 'س' },
    { day: 'چهارشنبه', short: 'چ' },
    { day: 'پنج‌شنبه', short: 'پ' },
    { day: 'جمعه', short: 'ج' },
  ];
  const dayBuckets = new Array<number>(7).fill(0);
  for (const bt of bankTxs) {
    const slot = parseShamsiParts(bt.date).day % 7;
    dayBuckets[slot] += bt.type === 'واریز' ? bt.amount : Math.round(bt.amount * 0.4);
  }
  for (const ch of cheques) {
    if (ch.status === 'برگشتی') continue;
    const slot = parseShamsiParts(ch.dueDate).day % 7;
    dayBuckets[slot] += Math.round(ch.amount * 0.35);
  }
  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده') continue;
    const slot = parseShamsiParts(inv.date).day % 7;
    dayBuckets[slot] += Math.round(inv.amount * 0.12);
  }
  const maxDayVal = Math.max(1, ...dayBuckets);
  const heightSteps = ['h-2', 'h-3', 'h-4', 'h-5', 'h-6', 'h-7'];
  const liquidity7Days: LiveLiquidityDayPoint[] = weekdayMeta.map((wm, idx) => {
    const amt = dayBuckets[idx];
    const ratio = amt / maxDayVal;
    const stepIdx = Math.min(heightSteps.length - 1, Math.floor(ratio * (heightSteps.length - 1)));
    return {
      day: wm.day,
      short: wm.short,
      amountIrr: amt,
      heightClass: heightSteps[stepIdx],
      tone:
        ratio >= 0.78
          ? 'bg-light-primary dark:bg-dark-primary'
          : ratio <= 0.35
          ? 'bg-warning/80'
          : 'bg-light-tertiary/75 dark:bg-dark-tertiary/75',
    };
  });

  // 6-Month Debit/Credit Turnover (combining analytical baseline + live extra journal turnover)
  const monthTurnoverDelta = new Map<number, { dr: number; cr: number }>();
  for (const j of journals) {
    if (SEED_JOURNAL_ID_SET.has(j.id)) continue;
    const { month } = parseShamsiParts(j.date);
    const cur = monthTurnoverDelta.get(month) ?? { dr: 0, cr: 0 };
    if (j.lineItems && j.lineItems.length > 0) {
      for (const l of j.lineItems) {
        cur.dr += l.debit;
        cur.cr += l.credit;
      }
    } else {
      cur.dr += j.debit;
      cur.cr += j.credit;
    }
    monthTurnoverDelta.set(month, cur);
  }
  const sixMonthTurnover = REPORTS_12MONTH_ANALYTICS.slice(5, 11).map((pt, idx) => {
    const monthNum = 6 + idx; // شهریور (6) تا بهمن (11)
    const extra = monthTurnoverDelta.get(monthNum) ?? { dr: 0, cr: 0 };
    return {
      month: pt.month,
      debitM: Math.round((pt.debit * 1_000_000 + extra.dr) / 1_000_000),
      creditM: Math.round((pt.credit * 1_000_000 + extra.cr) / 1_000_000),
    };
  });

  // Live Ledger Cards from live Trial Balance rows
  const findRow = (code: string) => trialRows.find((r) => r.code === code);
  const netRowBalance = (code: string) => {
    const r = findRow(code);
    if (!r) return 0;
    return r.closingDebit > 0 ? r.closingDebit : r.closingCredit;
  };
  const openChequeAlerts = cheques.filter(
    (c) => c.status === 'سررسید نزدیک' || c.status === 'برگشتی'
  ).length;
  const lowStockCount = inventory.filter((i) => i.qtyOnHand <= i.reorderPoint).length;

  const ledgerCards: LedgerStatus[] = [
    {
      id: 'ld-cash-ar',
      title: 'نقد، بانک و مطالبات تجاری',
      codeRange: '۱۰۱۰۱-۱۰۴۰۱',
      percent: bankReconcilePct,
      status: bankReconcilePct >= 75 && openChequeAlerts === 0 ? 'active' : 'full',
      icon: 'account_balance',
      subRows: [
        {
          title: 'صندوق مرکزی',
          code: '10101',
          balance: formatCompactRial(netRowBalance('10101'), currencyUnit),
          status: 'متوازن',
          statusTone: 'success',
        },
        {
          title: 'بانک‌ها و خزانه',
          code: '10201',
          balance: formatCompactRial(netRowBalance('10201'), currencyUnit),
          status: `${toPersianDigits(reconciledBankCount)}/${toPersianDigits(totalBankCount)} تطبیق`,
          statusTone: bankReconcilePct >= 50 ? 'success' : 'error',
        },
        {
          title: 'حساب‌های دریافتنی',
          code: '10401',
          balance: formatCompactRial(netRowBalance('10401'), currencyUnit),
          status: openReceivablesIrr > 0 ? 'مطالبه باز' : 'تسویه',
          statusTone: openChequeAlerts > 0 ? 'error' : 'success',
        },
      ],
    },
    {
      id: 'ld-inv-ap',
      title: 'موجودی کالا FIFO و تعهدات',
      codeRange: '۱۰۵۰۱-۶۰۱۰۱',
      percent: lowStockCount === 0 ? 96 : Math.max(45, 95 - lowStockCount * 15),
      status: lowStockCount > 0 || draftJournalsCount > 2 ? 'full' : 'active',
      icon: 'inventory_2',
      subRows: [
        {
          title: 'موجودی کالا (FIFO)',
          code: '10501',
          balance: formatCompactRial(netRowBalance('10501'), currencyUnit),
          status: lowStockCount > 0 ? `${toPersianDigits(lowStockCount)} کمبود` : 'کافی',
          statusTone: lowStockCount > 0 ? 'error' : 'success',
        },
        {
          title: 'حساب‌های پرداختنی',
          code: '30101',
          balance: formatCompactRial(netRowBalance('30101'), currencyUnit),
          status: openPayablesIrr > 0 ? 'جاری' : 'تسویه',
          statusTone: 'success',
        },
        {
          title: 'درآمد فروش خالص',
          code: '60101',
          balance: formatCompactRial(netRowBalance('60101'), currencyUnit),
          status: 'متوازن',
          statusTone: 'success',
        },
      ],
    },
  ];

  // Matrix Coding Activity Heatmap (4 account groups × 9 intensity cells derived from live journals)
  const groupPrefixes = [
    { code: '10100', title: 'صندوق و تنخواه', prefix: '101' },
    { code: '10200', title: 'حساب‌های بانکی', prefix: '102' },
    { code: '30100', title: 'حساب‌های پرداختنی', prefix: '301' },
    { code: '60100', title: 'درآمد فروش و خدمات', prefix: '601' },
  ];
  const matrixGroups: LiveMatrixGroup[] = groupPrefixes.map((gp) => {
    const cells = new Array<number>(9).fill(0);
    for (const j of journals) {
      const lines =
        j.lineItems && j.lineItems.length > 0
          ? j.lineItems
          : [{ accountCode: j.accountCode, debit: j.debit, credit: j.credit }];
      const daySlot = parseShamsiParts(j.date).day % 9;
      for (const l of lines) {
        if (normalizeDigitsToAscii(l.accountCode).startsWith(gp.prefix)) {
          cells[daySlot] += Math.max(1, Math.round(Math.max(l.debit, l.credit) / 8_000_000));
        }
      }
    }
    return {
      code: gp.code,
      title: gp.title,
      cells,
    };
  });

  // Live Spatial Hotspots Metrics
  const fifoQty = inventory.reduce((s, it) => s + it.qtyOnHand, 0);
  const fifoValueIrr = inventory.reduce((s, it) => s + it.totalValue, 0);
  const customsQty = inventory
    .filter((it) => it.warehouse.includes('گمرک') || it.warehouse.includes('رجایی'))
    .reduce((s, it) => s + it.qtyOnHand, 0);
  const fxCustomsCount = invoices.filter(
    (inv) => inv.currencyCode !== 'IRR' || inv.warehouse.includes('گمرک')
  ).length;
  const activeAssetsCount = assets.filter((a) => a.status === 'فعال').length;
  const nearDueChequesCount = cheques.filter(
    (c) => c.status === 'سررسید نزدیک' || c.status === 'برگشتی'
  ).length;

  // Live Jalali Due-Date Receivable/Payable Heatmap
  const activeYm = targetHeatmapYearMonth
    ? normalizeDigitsToAscii(targetHeatmapYearMonth)
    : (() => {
        const cur = parseShamsiParts(getTodayShamsi());
        const curKey = `${cur.year}/${String(cur.month).padStart(2, '0')}`;
        const activeMonths = new Set<string>();
        for (const ch of cheques) {
          if (ch.status === 'پاس شده') continue;
          const p = parseShamsiParts(ch.dueDate);
          activeMonths.add(`${p.year}/${String(p.month).padStart(2, '0')}`);
        }
        for (const inv of invoices) {
          if (inv.status === 'تسویه شده' || inv.status === 'ابطال‌شده' || inv.creditAmount <= 0) continue;
          const p = parseShamsiParts(inv.dueDate);
          activeMonths.add(`${p.year}/${String(p.month).padStart(2, '0')}`);
        }
        if (activeMonths.has(curKey) || activeMonths.size === 0) return curKey;
        return Array.from(activeMonths).sort((a, b) => a.localeCompare(b, 'en'))[0];
      })();
  const { year: hmYear, month: hmMonth } = parseShamsiParts(`${activeYm}/01`);
  const daysCount = hmMonth <= 6 ? 31 : hmMonth <= 11 ? 30 : 29;
  const monthTitle = `${SHAMSI_MONTH_NAMES[hmMonth] ?? 'آذر'} ${toPersianDigits(hmYear)}`;

  const dayItemsMap = new Map<number, LiveDueDateHeatmapItem[]>();

  for (const ch of cheques) {
    if (ch.status === 'پاس شده') continue;
    const p = parseShamsiParts(ch.dueDate);
    if (p.year === hmYear && p.month === hmMonth) {
      const list = dayItemsMap.get(p.day) ?? [];
      list.push({
        id: ch.id,
        kind: 'cheque',
        direction: ch.type === 'دریافتنی' ? 'receivable' : 'payable',
        title: `چک ${ch.chequeNumber} (${ch.bank})`,
        partyName: ch.party,
        amountIrr: ch.amount,
        dueDate: ch.dueDate,
        status: ch.status,
        targetTab: 'assets',
      });
      dayItemsMap.set(p.day, list);
    }
  }

  for (const inv of invoices) {
    if (inv.status === 'تسویه شده' || inv.status === 'ابطال‌شده' || inv.creditAmount <= 0) {
      continue;
    }
    const p = parseShamsiParts(inv.dueDate);
    if (p.year === hmYear && p.month === hmMonth) {
      const isReceivable =
        inv.invoiceType === 'sale' ||
        inv.invoiceType === 'proforma' ||
        inv.invoiceType === 'purchase_return';
      const list = dayItemsMap.get(p.day) ?? [];
      list.push({
        id: inv.id,
        kind: 'invoice',
        direction: isReceivable ? 'receivable' : 'payable',
        title: `فاکتور ${inv.invoiceNumber}`,
        partyName: inv.partyName,
        amountIrr: inv.creditAmount,
        dueDate: inv.dueDate,
        status: inv.status,
        targetTab: 'invoices',
      });
      dayItemsMap.set(p.day, list);
    }
  }

  let totalReceivableIrr = 0;
  let totalPayableIrr = 0;
  const maxDayVolume = Math.max(
    1,
    ...Array.from(dayItemsMap.values()).map((items) =>
      items.reduce((s, it) => s + it.amountIrr, 0)
    )
  );

  const days: LiveDueDateHeatmapDay[] = [];
  for (let d = 1; d <= daysCount; d += 1) {
    const items = dayItemsMap.get(d) ?? [];
    const receivableIrr = items
      .filter((x) => x.direction === 'receivable')
      .reduce((s, x) => s + x.amountIrr, 0);
    const payableIrr = items
      .filter((x) => x.direction === 'payable')
      .reduce((s, x) => s + x.amountIrr, 0);
    totalReceivableIrr += receivableIrr;
    totalPayableIrr += payableIrr;
    const vol = receivableIrr + payableIrr;
    const ratio = vol / maxDayVolume;
    const intensity: 0 | 1 | 2 | 3 | 4 =
      vol === 0 ? 0 : ratio > 0.72 ? 4 : ratio > 0.45 ? 3 : ratio > 0.18 ? 2 : 1;

    days.push({
      day: d,
      dateStr: `${toPersianDigits(hmYear)}/${toPersianDigits(String(hmMonth).padStart(2, '0'))}/${toPersianDigits(String(d).padStart(2, '0'))}`,
      receivableIrr,
      payableIrr,
      netIrr: receivableIrr - payableIrr,
      intensity,
      items,
    });
  }

  return {
    totalJournalsCount: journals.length,
    postedJournalsCount,
    draftJournalsCount,
    invoicesCount: invoices.length,
    openReceivablesIrr,
    openPayablesIrr,
    bankReconcilePct,
    reconciledBankCount,
    totalBankCount,
    activeBankAccountsCount,
    totalTrialDebitIrr,
    totalTrialCreditIrr,
    isTrialBalanced,
    cashflowModes,
    liquidity7Days,
    sixMonthTurnover,
    ledgerCards,
    matrixGroups,
    hotspots: {
      fifoQty,
      fifoValueIrr,
      lowStockCount,
      fxCustomsCount,
      customsQty,
      activeAssetsCount,
      nearDueChequesCount,
    },
    dueDateHeatmap: {
      yearMonth: `${hmYear}/${String(hmMonth).padStart(2, '0')}`,
      monthTitle,
      totalReceivableIrr,
      totalPayableIrr,
      days,
    },
  };
}

/* ============================================================================
 * 7. SMART BANK RECONCILIATION MATCHER & BANK STATEMENT PARSER
 * ============================================================================ */

export interface BankMatchCandidate {
  refCode: string;
  sourceKind: 'journal' | 'cheque';
  title: string;
  date: string;
  amountIrr: number;
  score: number;
  reason: string;
}

export interface BankTxMatchResult {
  bankTxId: string;
  candidates: BankMatchCandidate[];
  bestMatch: BankMatchCandidate | null;
}

function shamsiSerialDay(dateStr: string): number {
  const p = parseShamsiParts(dateStr);
  return p.year * 372 + p.month * 31 + p.day;
}

export function matchBankTransactionsToLedger(params: {
  bankTxs: BankTransaction[];
  journals: JournalEntry[];
  cheques: ChequeItem[];
}): Record<string, BankTxMatchResult> {
  const { bankTxs, journals, cheques } = params;
  const results: Record<string, BankTxMatchResult> = {};

  for (const tx of bankTxs) {
    const candidates: BankMatchCandidate[] = [];
    const txDescNorm = normalizeFuzzyText(`${tx.description} ${tx.bankName}`);
    const txDay = shamsiSerialDay(tx.date);

    for (const j of journals) {
      const amtDiff = Math.abs(j.debit - tx.amount);
      const lineBankMatch = (j.lineItems ?? []).some((l) =>
        normalizeDigitsToAscii(l.accountCode).startsWith('102')
      );
      const amtExact = amtDiff === 0;
      const amtClose = !amtExact && tx.amount > 0 && amtDiff / tx.amount <= 0.025;
      if (!amtExact && !amtClose) continue;

      let score = amtExact ? 65 : 42;
      const reasons: string[] = [amtExact ? 'تطابق دقیق مبلغ' : 'مبلغ نزدیک (±۲.۵٪)'];

      if (lineBankMatch || normalizeDigitsToAscii(j.accountCode).startsWith('102')) {
        score += 12;
        reasons.push('درگیر با حساب بانکی');
      }

      const dayDiff = Math.abs(shamsiSerialDay(j.date) - txDay);
      if (dayDiff === 0) {
        score += 15;
        reasons.push('هم‌تاریخ دقیق');
      } else if (dayDiff <= 4) {
        score += 9;
        reasons.push('بازه زمانی نزدیک');
      }

      const jWords = normalizeFuzzyText(`${j.description} ${j.partyName ?? ''} ${j.docNumber}`)
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      if (jWords.some((w) => txDescNorm.includes(w))) {
        score += 8;
        reasons.push('هم‌پوشانی شرح/طرف‌حساب');
      }

      candidates.push({
        refCode: j.docNumber,
        sourceKind: 'journal',
        title: `${j.docNumber} — ${j.description}`,
        date: j.date,
        amountIrr: j.debit,
        score: Math.min(100, score),
        reason: reasons.join(' · '),
      });
    }

    for (const ch of cheques) {
      const amtDiff = Math.abs(ch.amount - tx.amount);
      if (amtDiff !== 0) continue;
      const dirMatches =
        (tx.type === 'واریز' && ch.type === 'دریافتنی') ||
        (tx.type === 'برداشت' && ch.type === 'پرداختنی');
      let score = dirMatches ? 74 : 52;
      const reasons: string[] = ['تطابق مبلغ چک'];
      if (dirMatches) reasons.push(tx.type === 'واریز' ? 'چک دریافتنی' : 'چک پرداختنی');
      const dayDiff = Math.abs(shamsiSerialDay(ch.dueDate) - txDay);
      if (dayDiff <= 4) {
        score += 16;
        reasons.push('سررسید نزدیک');
      }
      if (txDescNorm.includes(normalizeFuzzyText(ch.party)) || txDescNorm.includes(normalizeFuzzyText(ch.chequeNumber))) {
        score += 10;
        reasons.push('تطابق طرف‌حساب/شماره چک');
      }
      candidates.push({
        refCode: ch.chequeNumber,
        sourceKind: 'cheque',
        title: `چک ${ch.chequeNumber} — ${ch.party}`,
        date: ch.dueDate,
        amountIrr: ch.amount,
        score: Math.min(100, score),
        reason: reasons.join(' · '),
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    results[tx.id] = {
      bankTxId: tx.id,
      candidates: candidates.slice(0, 4),
      bestMatch: candidates[0] ?? null,
    };
  }

  return results;
}

export function parseBankStatementRows(rows: string[][]): BankTransaction[] {
  const result: BankTransaction[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i].map((c) => c.trim());
    if (row.length < 3) continue;
    const joinedHeader = normalizeFuzzyText(row.join(' '));
    if (
      i === 0 &&
      (joinedHeader.includes('تاریخ') || joinedHeader.includes('date') || joinedHeader.includes('مبلغ'))
    ) {
      continue;
    }

    // Supported column layouts:
    // 1) [date, bankName, description, type(واریز/برداشت), amount]
    // 2) [date, description, deposit, withdrawal] or [bankName, date, description, type, amount]
    const looksLikeDateFirst = /\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(normalizeDigitsToAscii(row[0]));
    const dateRaw = looksLikeDateFirst ? row[0] : row[1] || getTodayShamsi();
    const dateNorm = normalizeDigitsToAscii(dateRaw).replace(/-/g, '/');

    let bankName = looksLikeDateFirst ? row[1] || 'بانک ملت — جاری' : row[0] || 'بانک ملت — جاری';
    let description = row[2] || 'تراکنش صورتحساب بانکی';
    let type: 'واریز' | 'برداشت' = 'واریز';
    let amount = 0;

    if (row.length >= 5) {
      const typeNorm = normalizeFuzzyText(row[3]);
      type = typeNorm.includes('برداشت') || typeNorm.includes('debit') || typeNorm.includes('out') ? 'برداشت' : 'واریز';
      amount = Math.abs(Number(normalizeDigitsToAscii(row[4]).replace(/[^0-9.-]/g, '')) || 0);
    } else if (row.length === 4) {
      const maybeDeposit = Math.abs(Number(normalizeDigitsToAscii(row[2]).replace(/[^0-9.-]/g, '')) || 0);
      const maybeWithdraw = Math.abs(Number(normalizeDigitsToAscii(row[3]).replace(/[^0-9.-]/g, '')) || 0);
      if (maybeDeposit > 0 || maybeWithdraw > 0) {
        description = row[1] || description;
        bankName = 'بانک وارداتی (CSV/Excel)';
        if (maybeWithdraw > maybeDeposit) {
          type = 'برداشت';
          amount = maybeWithdraw;
        } else {
          type = 'واریز';
          amount = maybeDeposit;
        }
      } else {
        const typeNorm = normalizeFuzzyText(row[2]);
        type = typeNorm.includes('برداشت') ? 'برداشت' : 'واریز';
        amount = Math.abs(Number(normalizeDigitsToAscii(row[3]).replace(/[^0-9.-]/g, '')) || 0);
      }
    } else {
      amount = Math.abs(Number(normalizeDigitsToAscii(row[row.length - 1]).replace(/[^0-9.-]/g, '')) || 0);
    }

    if (amount <= 0) continue;
    result.push({
      id: `bt-imp-${Date.now()}-${i}`,
      bankName,
      date: /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(dateNorm) ? dateNorm : getTodayShamsi(),
      description,
      amount,
      type,
      reconciled: false,
    });
  }
  return result;
}

export function buildBankReconciliationAdjustmentJournal(params: {
  tx: BankTransaction;
  adjustmentKind: 'bank_fee' | 'unmatched_clearing';
  docNumber: string;
  counterAccountCode?: string;
  counterAccountName?: string;
}): JournalEntry {
  const { tx, adjustmentKind, docNumber, counterAccountCode, counterAccountName } = params;
  const amt = Math.max(0, Math.round(tx.amount));
  const isWithdrawal = tx.type === 'برداشت';

  const acctCode =
    counterAccountCode ||
    (adjustmentKind === 'bank_fee'
      ? '70405'
      : isWithdrawal
      ? '30101'
      : '10401');
  const acctName =
    counterAccountName ||
    (adjustmentKind === 'bank_fee'
      ? 'هزینه کارمزد و خدمات بانکی'
      : isWithdrawal
      ? 'حساب‌های پرداختنی تجاری'
      : 'حساب‌های دریافتنی تجاری');

  const desc =
    adjustmentKind === 'bank_fee'
      ? `ثبت کارمزد / هزینه بانکی تطبیق مغایرت (${tx.bankName}) — ${tx.description}`
      : `تسویه مغایرت صورتحساب بانکی (${tx.bankName}) — ${tx.description}`;

  const rawLines = isWithdrawal
    ? [
        { accountCode: acctCode, accountName: acctName, description: desc, debit: amt, credit: 0 },
        { accountCode: '10201', accountName: tx.bankName, description: desc, debit: 0, credit: amt },
      ]
    : [
        { accountCode: '10201', accountName: tx.bankName, description: desc, debit: amt, credit: 0 },
        { accountCode: acctCode, accountName: acctName, description: desc, debit: 0, credit: amt },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-brec-${tx.id}-${Date.now()}`,
    docNumber,
    date: tx.date || getTodayShamsi(),
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `BREC-${tx.id}`,
    lineItems: lines,
  };
}

/* ============================================================================
 * 8. CUSTOMS CLEARANCE LANDED COST & BOM PRODUCTION & INSTALLMENT ENGINES
 * ============================================================================ */

export interface CustomsClearanceResult {
  updatedDossier: ImportDossier;
  nextInventory: InventoryItem[];
  nextFifoLayers: FifoCostLayer[];
  movement: WarehouseMovement;
  journal: JournalEntry;
  landedCostIrr: number;
  unitLandedCostIrr: number;
}

export function clearImportDossierToFifo(params: {
  dossier: ImportDossier;
  exchangeRateIrr: number;
  freightIrr: number;
  targetWarehouse: string;
  sku: string;
  productName: string;
  unit: string;
  qty: number;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  docNumber: string;
  date?: string;
}): CustomsClearanceResult {
  const {
    dossier,
    exchangeRateIrr,
    freightIrr,
    targetWarehouse,
    sku,
    productName,
    unit,
    qty,
    inventory,
    fifoLayers,
    docNumber,
    date,
  } = params;

  const cleanDate = date || getTodayShamsi();
  const cleanQty = Math.max(1, Number(qty) || 1);
  const cleanFxRate = Math.max(1, Math.round(exchangeRateIrr));
  const cleanFreight = Math.max(0, Math.round(freightIrr));
  const cifIrr = Math.round(dossier.foreignTotal * cleanFxRate);
  const dutyIrr = Math.max(0, Math.round(dossier.customsDutyIrr));
  const landedCostIrr = cifIrr + dutyIrr + cleanFreight;
  const unitLandedCostIrr = Math.round(landedCostIrr / cleanQty);

  const cleanSku = normalizeDigitsToAscii(sku).trim() || `IMP-${dossier.cotageNumber}`;
  const cleanName = productName.trim() || dossier.goodsDescription;
  const cleanWarehouse = targetWarehouse.trim() || 'انبار مرکزی تهران';

  const nextLayers = fifoLayers.map((l) => ({ ...l }));
  nextLayers.push({
    id: `fifo-imp-${cleanSku}-${Date.now()}`,
    sku: cleanSku,
    productName: cleanName,
    warehouse: cleanWarehouse,
    date: cleanDate,
    lotNumber: `COT-${dossier.cotageNumber}`,
    initialQty: cleanQty,
    remainingQty: cleanQty,
    unitCost: unitLandedCostIrr,
    sourceDoc: dossier.cotageNumber,
  });

  const existingIdx = inventory.findIndex(
    (it) => normalizeDigitsToAscii(it.sku).toLowerCase() === cleanSku.toLowerCase()
  );
  const nextInventory = inventory.map((it) => ({ ...it }));
  if (existingIdx >= 0) {
    const cur = nextInventory[existingIdx];
    const skuLayers = nextLayers.filter((l) => l.sku === cur.sku && l.remainingQty > 0);
    const nextQty = cur.qtyOnHand + cleanQty;
    const nextTotalVal = Math.round(
      skuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0)
    );
    nextInventory[existingIdx] = {
      ...cur,
      warehouse: cleanWarehouse,
      qtyOnHand: nextQty,
      fifoUnitCost: skuLayers[0]?.unitCost ?? unitLandedCostIrr,
      purchasePrice: unitLandedCostIrr,
      totalValue: nextTotalVal,
      lastBatchDate: cleanDate,
      lotNumber: `COT-${dossier.cotageNumber}`,
    };
  } else {
    nextInventory.unshift({
      id: `inv-imp-${Date.now()}`,
      sku: cleanSku,
      name: cleanName,
      category: 'واردات مستقیم',
      warehouse: cleanWarehouse,
      qtyOnHand: cleanQty,
      unit: unit || 'کیلوگرم',
      reorderPoint: Math.max(100, Math.round(cleanQty * 0.15)),
      fifoUnitCost: unitLandedCostIrr,
      purchasePrice: unitLandedCostIrr,
      salePriceWholesale: Math.round(unitLandedCostIrr * 1.24),
      salePricePartner: Math.round(unitLandedCostIrr * 1.18),
      salePriceRetail: Math.round(unitLandedCostIrr * 1.32),
      salePriceVip: Math.round(unitLandedCostIrr * 1.14),
      totalValue: landedCostIrr,
      lastBatchDate: cleanDate,
      lotNumber: `COT-${dossier.cotageNumber}`,
      cartonCount: Math.max(1, Math.round(cleanQty / 25)),
    });
  }

  const movement: WarehouseMovement = {
    id: `m-imp-${Date.now()}`,
    date: cleanDate,
    type: 'ورود',
    sku: cleanSku,
    itemName: cleanName,
    qty: cleanQty,
    unitCost: unitLandedCostIrr,
    referenceDoc: dossier.cotageNumber,
    warehouse: cleanWarehouse,
  };

  const desc = `ترخیص قطعی کوتاژ ${dossier.cotageNumber} (${cleanName} — ${toPersianDigits(cleanQty)} ${unit || 'کیلوگرم'})`;
  const rawLines = [
    {
      accountCode: '10501',
      accountName: 'موجودی کالا (بهای تمام‌شده FIFO)',
      description: `${desc} — بهای تمام‌شده با حقوق گمرکی و کرایه`,
      debit: landedCostIrr,
      credit: 0,
    },
    {
      accountCode: '30101',
      accountName: 'حساب‌های پرداختنی ارزی تامین‌کننده',
      description: `بهای ارزی ${toPersianDigits(dossier.foreignTotal)} ${dossier.currencyCode} × نرخ ${toPersianDigits(cleanFxRate)}`,
      partyName: dossier.supplierName,
      debit: 0,
      credit: cifIrr,
    },
    ...(dutyIrr + cleanFreight > 0
      ? [
          {
            accountCode: '10201',
            accountName: 'بانک و خزانه — پرداخت حقوق گمرکی و حمل',
            description: `حقوق ورودی گمرک ${dossier.customsOffice} + کرایه حمل ترخیص`,
            debit: 0,
            credit: dutyIrr + cleanFreight,
          },
        ]
      : []),
  ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  const journal: JournalEntry = {
    id: `j-cot-${dossier.id}-${Date.now()}`,
    docNumber,
    date: cleanDate,
    description: desc,
    accountCode: '10501',
    accountName: 'موجودی کالا (بهای تمام‌شده FIFO)',
    partyName: dossier.supplierName,
    costCenter: cleanWarehouse,
    voucherType: 'خرید',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: dossier.cotageNumber,
    lineItems: lines,
  };

  const updatedDossier: ImportDossier = {
    ...dossier,
    status: 'ترخیص شده',
    clearedDate: cleanDate,
    clearedSku: cleanSku,
    clearedQty: cleanQty,
    exchangeRateIrr: cleanFxRate,
    freightIrr: cleanFreight,
    landedCostIrr,
  };

  return {
    updatedDossier,
    nextInventory,
    nextFifoLayers: nextLayers,
    movement,
    journal,
    landedCostIrr,
    unitLandedCostIrr,
  };
}

export interface BomExecutionResult {
  nextInventory: InventoryItem[];
  nextFifoLayers: FifoCostLayer[];
  movements: WarehouseMovement[];
  journal: JournalEntry;
  rawCostIrr: number;
  finishedValueIrr: number;
  wasteCostIrr: number;
  goodOutputQty: number;
  finishedUnitCostIrr: number;
  outputSku: string;
}

export function executeBomProductionRun(params: {
  formula: BomFormulaRecord;
  batches: number;
  targetWarehouse: string;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  docNumber: string;
  date?: string;
}): BomExecutionResult {
  const { formula, batches, targetWarehouse, inventory, fifoLayers, docNumber, date } = params;
  const prodDate = date || getTodayShamsi();
  const cleanBatches = Math.max(1, Number(batches) || 1);
  const cleanWarehouse = targetWarehouse.trim() || 'انبار مرکزی تهران';

  let curInventory = inventory.map((it) => ({ ...it }));
  let curLayers = fifoLayers.map((l) => ({ ...l }));
  const movements: WarehouseMovement[] = [];
  let rawCostIrr = 0;

  for (const comp of formula.components) {
    const consumeQty = Number((comp.qtyPerBatch * cleanBatches).toFixed(3));
    if (consumeQty <= 0) continue;

    const compSkuNorm = normalizeDigitsToAscii(comp.sku).toLowerCase();
    const compNameNorm = normalizeFuzzyText(comp.name);
    const invIdx = curInventory.findIndex(
      (it) =>
        normalizeDigitsToAscii(it.sku).toLowerCase() === compSkuNorm ||
        normalizeFuzzyText(it.name).includes(compNameNorm)
    );

    if (invIdx >= 0) {
      const target = curInventory[invIdx];
      const fifoOut = applyManualInventoryMovementAndFifo({
        item: target,
        type: 'خروج',
        qty: consumeQty,
        unitCost: target.fifoUnitCost,
        referenceDoc: `BOM-${formula.outputSku}`,
        date: prodDate,
        fifoLayers: curLayers,
      });
      curInventory[invIdx] = fifoOut.updatedItem;
      curLayers = fifoOut.nextFifoLayers;
      movements.push(fifoOut.movement);
      rawCostIrr += fifoOut.totalValueDeltaIrr;
    } else {
      const fallbackCost = Math.round(consumeQty * 850_000);
      rawCostIrr += fallbackCost;
      movements.push({
        id: `m-bom-raw-${Date.now()}-${comp.sku}`,
        date: prodDate,
        type: 'خروج',
        sku: comp.sku,
        itemName: comp.name,
        qty: consumeQty,
        unitCost: 850_000,
        referenceDoc: `BOM-${formula.outputSku}`,
        warehouse: cleanWarehouse,
      });
    }
  }

  rawCostIrr = Math.max(0, Math.round(rawCostIrr));
  const grossOutputQty = cleanBatches * formula.batchSizeKg;
  const goodOutputQty = Math.max(
    1,
    Number((grossOutputQty * Math.max(0.05, 1 - formula.wastePct / 100)).toFixed(2))
  );
  const wasteCostIrr = Math.round(rawCostIrr * (Math.min(50, Math.max(0, formula.wastePct)) / 100));
  const finishedValueIrr = Math.max(0, rawCostIrr - wasteCostIrr);
  const finishedUnitCostIrr = Math.round(finishedValueIrr / Math.max(1, goodOutputQty));

  const outSku = normalizeDigitsToAscii(formula.outputSku).trim();
  const outIdx = curInventory.findIndex(
    (it) => normalizeDigitsToAscii(it.sku).toLowerCase() === outSku.toLowerCase()
  );

  if (outIdx >= 0) {
    const fifoIn = applyManualInventoryMovementAndFifo({
      item: curInventory[outIdx],
      type: 'ورود',
      qty: goodOutputQty,
      unitCost: finishedUnitCostIrr,
      referenceDoc: `PROD-${docNumber}`,
      date: prodDate,
      fifoLayers: curLayers,
    });
    curInventory[outIdx] = fifoIn.updatedItem;
    curLayers = fifoIn.nextFifoLayers;
    movements.unshift(fifoIn.movement);
  } else {
    curLayers.push({
      id: `fifo-bom-${outSku}-${Date.now()}`,
      sku: outSku,
      productName: formula.outputName,
      warehouse: cleanWarehouse,
      date: prodDate,
      lotNumber: `BOM-${String(Date.now()).slice(-4)}`,
      initialQty: goodOutputQty,
      remainingQty: goodOutputQty,
      unitCost: finishedUnitCostIrr,
      sourceDoc: `PROD-${docNumber}`,
    });
    curInventory.unshift({
      id: `inv-bom-${Date.now()}`,
      sku: outSku,
      name: formula.outputName,
      category: 'محصول ساخته شده',
      warehouse: cleanWarehouse,
      qtyOnHand: goodOutputQty,
      unit: 'کیلوگرم',
      reorderPoint: Math.max(50, Math.round(goodOutputQty * 0.2)),
      fifoUnitCost: finishedUnitCostIrr,
      purchasePrice: finishedUnitCostIrr,
      salePriceWholesale: Math.round(finishedUnitCostIrr * 1.28),
      salePricePartner: Math.round(finishedUnitCostIrr * 1.22),
      salePriceRetail: Math.round(finishedUnitCostIrr * 1.38),
      salePriceVip: Math.round(finishedUnitCostIrr * 1.18),
      totalValue: finishedValueIrr,
      lastBatchDate: prodDate,
      lotNumber: `BOM-${String(Date.now()).slice(-4)}`,
      cartonCount: Math.max(1, Math.round(goodOutputQty / 25)),
    });
    movements.unshift({
      id: `m-bom-out-${Date.now()}`,
      date: prodDate,
      type: 'ورود',
      sku: outSku,
      itemName: formula.outputName,
      qty: goodOutputQty,
      unitCost: finishedUnitCostIrr,
      referenceDoc: `PROD-${docNumber}`,
      warehouse: cleanWarehouse,
    });
  }

  const desc = `تولید کارگاهی BOM (${formula.outputName} — ${toPersianDigits(cleanBatches)} بچ / خروجی خالص ${toPersianDigits(goodOutputQty)} کیلوگرم)`;
  const rawLines = [
    {
      accountCode: '10501',
      accountName: 'موجودی کالای ساخته‌شده (FIFO)',
      description: `${desc} — ورود محصول سالم به انبار`,
      debit: finishedValueIrr,
      credit: 0,
    },
    ...(wasteCostIrr > 0
      ? [
          {
            accountCode: '70204',
            accountName: 'هزینه ضایعات نرمال خط تولید',
            description: `ضایعات تولیدی (${toPersianDigits(formula.wastePct)}٪ از مصرف مواد)`,
            debit: wasteCostIrr,
            credit: 0,
          },
        ]
      : []),
    {
      accountCode: '10501',
      accountName: 'موجودی مواد اولیه مصرفی (FIFO)',
      description: `مصرف مواد اولیه مطابق فرمول ${formula.outputSku}`,
      debit: 0,
      credit: rawCostIrr,
    },
  ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  const journal: JournalEntry = {
    id: `j-bom-${formula.id}-${Date.now()}`,
    docNumber,
    date: prodDate,
    description: desc,
    accountCode: '10501',
    accountName: 'موجودی کالای ساخته‌شده (FIFO)',
    costCenter: cleanWarehouse,
    voucherType: 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `BOM-${formula.outputSku}`,
    lineItems: lines,
  };

  return {
    nextInventory: curInventory,
    nextFifoLayers: curLayers,
    movements,
    journal,
    rawCostIrr,
    finishedValueIrr,
    wasteCostIrr,
    goodOutputQty,
    finishedUnitCostIrr,
    outputSku: outSku,
  };
}

export function buildInstallmentReceiptJournal(params: {
  contractNumber: string;
  customerName: string;
  installmentAmountIrr: number;
  installmentIndex: number;
  docNumber: string;
  date?: string;
}): JournalEntry {
  const { contractNumber, customerName, installmentAmountIrr, installmentIndex, docNumber, date } = params;
  const amt = Math.max(0, Math.round(installmentAmountIrr));
  const desc = `وصول قسط ${toPersianDigits(installmentIndex)} قرارداد اقساط ${contractNumber} — ${customerName}`;
  const { lines, total } = normalizeBalancedLines([
    {
      accountCode: '10201',
      accountName: 'بانک و خزانه',
      description: desc,
      debit: amt,
      credit: 0,
    },
    {
      accountCode: '10401',
      accountName: 'حساب‌های دریافتنی تجاری (اقساط)',
      description: desc,
      partyName: customerName,
      debit: 0,
      credit: amt,
    },
  ]);

  return {
    id: `j-inst-${contractNumber}-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: '10201',
    accountName: 'بانک و خزانه',
    partyName: customerName,
    costCenter: 'فروش تهران',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: contractNumber,
    lineItems: lines,
  };
}

/* ============================================================================
 * 9. LIVE 12-MONTH ANALYTICS & FINANCIAL RATIOS
 * ============================================================================ */

export interface LiveFinancialRatios {
  currentRatio: number;
  quickRatio: number;
  netMarginPct: number;
  grossMarginPct: number;
  totalRevenueIrr: number;
  totalExpenseIrr: number;
  netProfitIrr: number;
}

export function computeLiveFinancialRatios(trialRows: TrialBalanceRow[]): LiveFinancialRatios {
  const sumDebitsByPrefix = (prefixes: string[]) =>
    trialRows
      .filter((r) => prefixes.some((p) => r.code.startsWith(p)))
      .reduce((s, r) => s + Math.max(0, r.closingDebit - r.closingCredit), 0);
  const sumCreditsByPrefix = (prefixes: string[]) =>
    trialRows
      .filter((r) => prefixes.some((p) => r.code.startsWith(p)))
      .reduce((s, r) => s + Math.max(0, r.closingCredit - r.closingDebit), 0);

  const cashBankAr = sumDebitsByPrefix(['101', '102', '103', '104']);
  const inventoryVal = sumDebitsByPrefix(['105']);
  const currentAssets = cashBankAr + inventoryVal;
  const currentLiabilities = Math.max(1, sumCreditsByPrefix(['301', '302', '305']));

  const totalRevenueIrr = sumCreditsByPrefix(['601', '602', '6']);
  const cogsIrr = sumDebitsByPrefix(['701']);
  const totalExpenseIrr = sumDebitsByPrefix(['7']);
  const netProfitIrr = totalRevenueIrr - totalExpenseIrr;

  return {
    currentRatio: Number((currentAssets / currentLiabilities).toFixed(2)),
    quickRatio: Number((cashBankAr / currentLiabilities).toFixed(2)),
    netMarginPct:
      totalRevenueIrr > 0 ? Number(((netProfitIrr / totalRevenueIrr) * 100).toFixed(1)) : 0,
    grossMarginPct:
      totalRevenueIrr > 0
        ? Number((((totalRevenueIrr - cogsIrr) / totalRevenueIrr) * 100).toFixed(1))
        : 0,
    totalRevenueIrr,
    totalExpenseIrr,
    netProfitIrr,
  };
}

export function computeLive12MonthAnalytics(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  includeDrafts?: boolean;
  dateFrom?: string;
  dateTo?: string;
}): MonthlyAnalyticsPoint[] {
  const { journals, invoices, includeDrafts = true, dateFrom, dateTo } = params;
  const extraByMonth = new Map<
    number,
    { dr: number; cr: number; sales: number; cogs: number; expense: number }
  >();

  for (const j of journals) {
    if (SEED_JOURNAL_ID_SET.has(j.id)) continue;
    if (!includeDrafts && j.status === 'پیش‌نویس') continue;
    if ((dateFrom || dateTo) && !isDateInShamsiRange(j.date, dateFrom, dateTo)) continue;
    const { month } = parseShamsiParts(j.date);
    const cur = extraByMonth.get(month) ?? { dr: 0, cr: 0, sales: 0, cogs: 0, expense: 0 };
    const lines =
      j.lineItems && j.lineItems.length > 0
        ? j.lineItems
        : [{ accountCode: j.accountCode, debit: j.debit, credit: j.credit }];
    for (const l of lines) {
      cur.dr += l.debit;
      cur.cr += l.credit;
      const code = normalizeDigitsToAscii(l.accountCode);
      if (code.startsWith('601') || code.startsWith('602')) cur.sales += l.credit - l.debit;
      if (code.startsWith('701')) cur.cogs += l.debit - l.credit;
      else if (code.startsWith('7')) cur.expense += l.debit - l.credit;
    }
    extraByMonth.set(month, cur);
  }

  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.invoiceType === 'proforma') continue;
    if ((dateFrom || dateTo) && !isDateInShamsiRange(inv.date, dateFrom, dateTo)) continue;
    if (inv.id.startsWith('inv-')) {
      const idxNum = Number(inv.id.replace('inv-', ''));
      if (Number.isFinite(idxNum) && idxNum >= 1 && idxNum <= 10) continue;
    }
    const { month } = parseShamsiParts(inv.date);
    const cur = extraByMonth.get(month) ?? { dr: 0, cr: 0, sales: 0, cogs: 0, expense: 0 };
    if (inv.invoiceType === 'sale') {
      cur.sales += Math.max(0, inv.subtotal - inv.discountAmount);
    }
    extraByMonth.set(month, cur);
  }

  const fromMonth = dateFrom ? parseShamsiParts(dateFrom).month : 1;
  const toMonth = dateTo ? parseShamsiParts(dateTo).month : 12;

  return REPORTS_12MONTH_ANALYTICS.map((basePt, idx) => {
    const m = idx + 1;
    if (m < fromMonth || m > toMonth) {
      return {
        month: basePt.month,
        debit: 0,
        credit: 0,
        revenue: 0,
        cogs: 0,
        expense: 0,
        netProfit: 0,
      };
    }
    const extra = extraByMonth.get(m);
    if (!extra) return { ...basePt };

    const debit = Math.round(basePt.debit + extra.dr / 1_000_000);
    const credit = Math.round(basePt.credit + extra.cr / 1_000_000);
    const revenue = Math.round(basePt.revenue + Math.max(0, extra.sales) / 1_000_000);
    const cogs = Math.round(basePt.cogs + Math.max(0, extra.cogs) / 1_000_000);
    const expense = Math.round(basePt.expense + Math.max(0, extra.expense) / 1_000_000);
    return {
      month: basePt.month,
      debit,
      credit,
      revenue,
      cogs,
      expense,
      netProfit: revenue - cogs - expense,
    };
  });
}

/* ============================================================================
 * 10. REAL DOUBLE-ENTRY OPS, ACCOUNTING INTEGRITY AUDIT & SMART RISK ALERTS
 * ============================================================================ */

export function buildFundTransferJournal(params: {
  fromAccountName: string;
  toAccountName: string;
  amountIrr: number;
  note?: string;
  docNumber: string;
  date?: string;
}): JournalEntry {
  const { fromAccountName, toAccountName, amountIrr, note, docNumber, date } = params;
  const amt = Math.max(0, Math.round(amountIrr));
  const fromCode = fromAccountName.includes('صندوق')
    ? '10101'
    : fromAccountName.includes('تنخواه')
    ? '10102'
    : '10201';
  const toCode = toAccountName.includes('صندوق')
    ? '10101'
    : toAccountName.includes('تنخواه')
    ? '10102'
    : '10202';
  const desc = `انتقال وجه بین‌حسابی: ${fromAccountName} ← ${toAccountName}${note ? ` (${note})` : ''}`;
  const { lines, total } = normalizeBalancedLines([
    { accountCode: toCode, accountName: toAccountName, description: desc, debit: amt, credit: 0 },
    { accountCode: fromCode, accountName: fromAccountName, description: desc, debit: 0, credit: amt },
  ]);
  return {
    id: `j-tr-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: toCode,
    accountName: toAccountName,
    voucherType: 'خزانه‌داری',
    costCenter: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `TRF-${String(Date.now()).slice(-4)}`,
    lineItems: lines,
  };
}

export function buildPettyCashJournal(params: {
  fundTitle: string;
  deltaIrr: number;
  reason: string;
  counterAccountCode?: string;
  counterAccountName?: string;
  docNumber: string;
  date?: string;
}): JournalEntry {
  const {
    fundTitle,
    deltaIrr,
    reason,
    counterAccountCode,
    counterAccountName,
    docNumber,
    date,
  } = params;
  const amt = Math.max(0, Math.round(Math.abs(deltaIrr)));
  const isReplenish = deltaIrr > 0;
  const desc = isReplenish
    ? `شارژ مجدد تنخواه «${fundTitle}»: ${reason}`
    : `ثبت هزینه از تنخواه «${fundTitle}»: ${reason}`;

  const rawLines = isReplenish
    ? [
        { accountCode: '10102', accountName: `تنخواه‌گردان — ${fundTitle}`, description: desc, debit: amt, credit: 0 },
        {
          accountCode: counterAccountCode || '10201',
          accountName: counterAccountName || 'بانک و خزانه',
          description: desc,
          debit: 0,
          credit: amt,
        },
      ]
    : [
        {
          accountCode: counterAccountCode || '70401',
          accountName: counterAccountName || 'هزینه‌های عمومی و اداری',
          description: desc,
          debit: amt,
          credit: 0,
        },
        { accountCode: '10102', accountName: `تنخواه‌گردان — ${fundTitle}`, description: desc, debit: 0, credit: amt },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-pc-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    voucherType: 'خزانه‌داری',
    costCenter: 'تنخواه‌گردان',
    debit: total,
    credit: total,
    status: 'قطعی',
    lineItems: lines,
  };
}

export function buildRecurringVoucherJournal(params: {
  title: string;
  accountCode: string;
  accountName: string;
  amountIrr: number;
  costCenter: string;
  counterAccountCode?: string;
  counterAccountName?: string;
  docNumber: string;
  date?: string;
}): JournalEntry {
  const {
    title,
    accountCode,
    accountName,
    amountIrr,
    costCenter,
    counterAccountCode,
    counterAccountName,
    docNumber,
    date,
  } = params;
  const amt = Math.max(0, Math.round(amountIrr));
  const codeNorm = normalizeDigitsToAscii(accountCode);
  const isRevenue = codeNorm.startsWith('6');
  const desc = `اجرای خودکار سند تکرارشونده: ${title}`;

  const rawLines = isRevenue
    ? [
        {
          accountCode: counterAccountCode || '10201',
          accountName: counterAccountName || 'بانک و خزانه',
          description: desc,
          debit: amt,
          credit: 0,
        },
        { accountCode, accountName, description: desc, debit: 0, credit: amt },
      ]
    : [
        { accountCode, accountName, description: desc, debit: amt, credit: 0 },
        {
          accountCode: counterAccountCode || (codeNorm.startsWith('7') ? '30101' : '10201'),
          accountName:
            counterAccountName || (codeNorm.startsWith('7') ? 'حساب‌های پرداختنی تجاری' : 'بانک و خزانه'),
          description: desc,
          debit: 0,
          credit: amt,
        },
      ];

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    id: `j-rec-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: lines[0].accountCode,
    accountName: lines[0].accountName,
    voucherType: 'عمومی',
    costCenter,
    debit: total,
    credit: total,
    status: 'پیش‌نویس',
    lineItems: lines,
  };
}

export function buildDyeLotReworkJournal(params: {
  lotCode: string;
  shadeName: string;
  productName: string;
  weightKg: number;
  reworkCostIrr: number;
  docNumber: string;
  date?: string;
}): JournalEntry {
  const { lotCode, shadeName, productName, weightKg, reworkCostIrr, docNumber, date } = params;
  const amt = Math.max(0, Math.round(reworkCostIrr));
  const desc = `هزینه تکرار رنگ / ضایعات لات ${lotCode} (${shadeName} — ${productName}، ${toPersianDigits(weightKg)} کیلوگرم)`;
  const { lines, total } = normalizeBalancedLines([
    {
      accountCode: '70204',
      accountName: 'هزینه ضایعات و اصلاح کیفیت تولید',
      description: desc,
      debit: amt,
      credit: 0,
    },
    {
      accountCode: '30101',
      accountName: 'حساب‌های پرداختنی کارخانه رنگرزی',
      description: desc,
      debit: 0,
      credit: amt,
    },
  ]);
  return {
    id: `j-dye-${lotCode}-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: '70204',
    accountName: 'هزینه ضایعات و اصلاح کیفیت تولید',
    costCenter: 'تولید و رنگرزی',
    voucherType: 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: `DYE-${lotCode}`,
    lineItems: lines,
  };
}

export interface IntegrityFinding {
  id: string;
  severity: 'error' | 'warning' | 'pass';
  category: string;
  title: string;
  count: number;
  details: string;
  targetTab: 'ledger' | 'invoices' | 'inventory' | 'assets' | 'parties' | 'reports';
  repairAction?: 'upgrade_single_line' | 'sync_fifo_values' | 'renumber_journals';
  affectedRefs?: string[];
}

export interface AccountingIntegrityAuditResult {
  scorePct: number;
  errorCount: number;
  warningCount: number;
  passCount: number;
  findings: IntegrityFinding[];
  unbalancedJournalIds: string[];
  singleLineJournalIds: string[];
  fifoMismatchSkus: string[];
}

export function runAccountingIntegrityAudit(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
  cheques: ChequeItem[];
  bankTxs: BankTransaction[];
  parties: PartyRecord[];
}): AccountingIntegrityAuditResult {
  const { journals, invoices, inventory, fifoLayers, cheques, bankTxs, parties } = params;
  const findings: IntegrityFinding[] = [];

  const unbalancedIds: string[] = [];
  const unbalancedRefs: string[] = [];
  for (const j of journals) {
    let dr = j.debit;
    let cr = j.credit;
    if (j.lineItems && j.lineItems.length > 0) {
      dr = j.lineItems.reduce((s, l) => s + Math.round(l.debit), 0);
      cr = j.lineItems.reduce((s, l) => s + Math.round(l.credit), 0);
    }
    if (Math.abs(dr - cr) > 1 || Math.abs(j.debit - j.credit) > 1) {
      unbalancedIds.push(j.id);
      unbalancedRefs.push(j.docNumber);
    }
  }
  findings.push({
    id: 'audit-unbalanced',
    severity: unbalancedIds.length > 0 ? 'error' : 'pass',
    category: 'توازن دفتر روزنامه',
    title: 'کنترل توازن دوطرفه اسناد حسابداری (Dr = Cr)',
    count: unbalancedIds.length,
    details:
      unbalancedIds.length > 0
        ? `اسناد نامتوازن شناسایی شدند: ${unbalancedRefs.slice(0, 5).join('، ')}`
        : `تمامی ${toPersianDigits(journals.length)} سند حسابداری کاملاً متوازن هستند.`,
    targetTab: 'ledger',
    affectedRefs: unbalancedRefs.slice(0, 6),
  });

  const singleLineIds = journals
    .filter((j) => !j.lineItems || j.lineItems.length < 2)
    .map((j) => j.id);
  findings.push({
    id: 'audit-single-line',
    severity: singleLineIds.length > 0 ? 'warning' : 'pass',
    category: 'کیفیت آرتیکل‌ها',
    title: 'اسناد تک‌خطی فاقد آرتیکل مقابل (Counter-Account)',
    count: singleLineIds.length,
    details:
      singleLineIds.length > 0
        ? `${toPersianDigits(singleLineIds.length)} سند قدیمی فقط یک سرفصل دارند و بهتر است به سند دوطرفه کامل ارتقا یابند.`
        : 'تمامی اسناد دارای حداقل دو آرتیکل بدهکار و بستانکار شفاف هستند.',
    targetTab: 'ledger',
    repairAction: singleLineIds.length > 0 ? 'upgrade_single_line' : undefined,
  });

  const seenDoc = new Map<string, number>();
  for (const j of journals) seenDoc.set(j.docNumber, (seenDoc.get(j.docNumber) ?? 0) + 1);
  const dupDocs = Array.from(seenDoc.entries()).filter(([, c]) => c > 1).map(([k]) => k);

  const seenInv = new Map<string, number>();
  for (const inv of invoices) seenInv.set(inv.invoiceNumber, (seenInv.get(inv.invoiceNumber) ?? 0) + 1);
  const dupInvs = Array.from(seenInv.entries()).filter(([, c]) => c > 1).map(([k]) => k);

  const dupTotal = dupDocs.length + dupInvs.length;
  findings.push({
    id: 'audit-duplicates',
    severity: dupTotal > 0 ? 'error' : 'pass',
    category: 'یکتایی شماره اسناد',
    title: 'کشف شماره سند یا شماره فاکتور تکراری',
    count: dupTotal,
    details:
      dupTotal > 0
        ? `موارد تکراری: ${[...dupDocs, ...dupInvs].slice(0, 5).join('، ')}`
        : 'هیچ شماره سند یا فاکتور تکراری در سامانه وجود ندارد.',
    targetTab: dupDocs.length > 0 ? 'ledger' : 'invoices',
    repairAction: dupDocs.length > 0 ? 'renumber_journals' : undefined,
    affectedRefs: [...dupDocs, ...dupInvs].slice(0, 6),
  });

  const draftCount = journals.filter((j) => j.status === 'پیش‌نویس').length;
  findings.push({
    id: 'audit-drafts',
    severity: draftCount > 0 ? 'warning' : 'pass',
    category: 'آمادگی بستن دوره',
    title: 'اسناد پیش‌نویس نیازمند قطعی‌سازی',
    count: draftCount,
    details:
      draftCount > 0
        ? `${toPersianDigits(draftCount)} سند پیش‌نویس هنوز قطعی نشده‌اند و ممکن است در تراز نهایی محاسبه نشوند.`
        : 'تمامی اسناد در وضعیت قطعی قرار دارند.',
    targetTab: 'ledger',
  });

  const fifoMismatchSkus: string[] = [];
  for (const item of inventory) {
    const skuLayers = fifoLayers.filter((l) => l.sku === item.sku && l.remainingQty > 0);
    if (skuLayers.length === 0) continue;
    const layerVal = Math.round(skuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0));
    if (Math.abs(layerVal - Math.round(item.totalValue)) > 1000) {
      fifoMismatchSkus.push(item.sku);
    }
  }
  findings.push({
    id: 'audit-fifo-drift',
    severity: fifoMismatchSkus.length > 0 ? 'warning' : 'pass',
    category: 'انطباق انبار و FIFO',
    title: 'مغایرت ارزش کاردکس کالا با مجموع لایه‌های FIFO',
    count: fifoMismatchSkus.length,
    details:
      fifoMismatchSkus.length > 0
        ? `کدهای کالا با اختلاف ارزش لایه‌ای: ${fifoMismatchSkus.slice(0, 5).join('، ')}`
        : 'ارزش تمامی کالاها با لایه‌های فعال FIFO منطبق است.',
    targetTab: 'inventory',
    repairAction: fifoMismatchSkus.length > 0 ? 'sync_fifo_values' : undefined,
    affectedRefs: fifoMismatchSkus.slice(0, 6),
  });

  const unreconciledBank = bankTxs.filter((b) => !b.reconciled).length;
  findings.push({
    id: 'audit-bank-recon',
    severity: unreconciledBank > 0 ? 'warning' : 'pass',
    category: 'خزانه‌داری و بانک',
    title: 'تراکنش‌های بانکی تطبیق‌نشده',
    count: unreconciledBank,
    details:
      unreconciledBank > 0
        ? `${toPersianDigits(unreconciledBank)} تراکنش بانکی هنوز با دفتر کل تطبیق داده نشده‌اند.`
        : 'تمام تراکنش‌های بانکی با اسناد حسابداری تطبیق داده شده‌اند.',
    targetTab: 'assets',
  });

  const riskyCheques = cheques.filter(
    (c) => c.status === 'برگشتی' || c.status === 'سررسید نزدیک'
  ).length;
  const overdueInvoices = invoices.filter(
    (i) => i.status !== 'تسویه شده' && i.status !== 'ابطال‌شده' && (getInvoiceDaysOverdue(i.dueDate) ?? 0) > 0
  ).length;
  findings.push({
    id: 'audit-receivables-cheques',
    severity: riskyCheques + overdueInvoices > 0 ? 'warning' : 'pass',
    category: 'کنترل مطالبات و چک‌ها',
    title: 'چک‌های نزدیک سررسید / برگشتی و فاکتورهای معوق',
    count: riskyCheques + overdueInvoices,
    details:
      riskyCheques + overdueInvoices > 0
        ? `${toPersianDigits(riskyCheques)} فقره چک حساس و ${toPersianDigits(overdueInvoices)} فاکتور سررسیدگذشته ثبت شده است.`
        : 'چک حساس یا فاکتور معوقی وجود ندارد.',
    targetTab: overdueInvoices > 0 ? 'invoices' : 'assets',
  });

  let overCreditCount = 0;
  for (const p of parties) {
    if (p.creditLimit <= 0) continue;
    const openBal = invoices
      .filter((i) => i.partyName === p.name && i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
      .reduce((s, i) => s + i.creditAmount, 0);
    if (openBal > p.creditLimit) overCreditCount += 1;
  }
  findings.push({
    id: 'audit-credit-limit',
    severity: overCreditCount > 0 ? 'warning' : 'pass',
    category: 'سقف اعتبار مشتریان',
    title: 'مشتریان دارای عبور از سقف اعتبار مصوب',
    count: overCreditCount,
    details:
      overCreditCount > 0
        ? `${toPersianDigits(overCreditCount)} طرف‌حساب بدهی باز بیشتر از سقف اعتبار تعریف‌شده دارند.`
        : 'تمامی مشتریان در محدوده مجاز اعتبار خود هستند.',
    targetTab: 'parties',
  });

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const passCount = findings.filter((f) => f.severity === 'pass').length;
  const scorePct = Math.max(
    0,
    Math.min(100, Math.round(100 - errorCount * 18 - warningCount * 6))
  );

  return {
    scorePct,
    errorCount,
    warningCount,
    passCount,
    findings,
    unbalancedJournalIds: unbalancedIds,
    singleLineJournalIds: singleLineIds,
    fifoMismatchSkus,
  };
}

export function upgradeLegacySingleLineJournals(journals: JournalEntry[]): {
  nextJournals: JournalEntry[];
  upgradedCount: number;
} {
  let upgradedCount = 0;
  const nextJournals = journals.map((j) => {
    if (j.lineItems && j.lineItems.length >= 2) return j;
    const amt = Math.max(0, Math.round(Math.max(j.debit, j.credit)));
    if (amt <= 0) return j;
    const code = normalizeDigitsToAscii(j.accountCode || '10101');
    const counterCode =
      code.startsWith('10102') || code.startsWith('102')
        ? '10201'
        : code.startsWith('7')
        ? '30101'
        : code.startsWith('6')
        ? '10401'
        : '10201';
    const counterName =
      counterCode === '30101'
        ? 'حساب‌های پرداختنی تجاری'
        : counterCode === '10401'
        ? 'حساب‌های دریافتنی تجاری'
        : 'بانک و خزانه';
    const safeCounterCode = counterCode === code ? '10101' : counterCode;
    const safeCounterName = counterCode === code ? 'صندوق مرکزی' : counterName;

    upgradedCount += 1;
    return {
      ...j,
      debit: amt,
      credit: amt,
      lineItems: [
        {
          accountCode: code,
          accountName: j.accountName,
          partyName: j.partyName,
          description: j.description,
          debit: amt,
          credit: 0,
        },
        {
          accountCode: safeCounterCode,
          accountName: safeCounterName,
          partyName: j.partyName,
          description: `آرتیکل مقابل (${j.description})`,
          debit: 0,
          credit: amt,
        },
      ],
    };
  });

  return { nextJournals, upgradedCount };
}

export function reconcileInventoryValuesFromFifo(
  inventory: InventoryItem[],
  fifoLayers: FifoCostLayer[]
): { nextInventory: InventoryItem[]; repairedCount: number } {
  let repairedCount = 0;
  const nextInventory = inventory.map((item) => {
    const skuLayers = fifoLayers.filter((l) => l.sku === item.sku && l.remainingQty > 0);
    if (skuLayers.length === 0) return item;
    const layerVal = Math.round(skuLayers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0));
    const firstUnit = skuLayers[0].unitCost;
    if (Math.abs(layerVal - Math.round(item.totalValue)) <= 1000) return item;
    repairedCount += 1;
    return {
      ...item,
      totalValue: layerVal,
      fifoUnitCost: firstUnit,
    };
  });
  return { nextInventory, repairedCount };
}

export interface SmartRiskAlert {
  id: string;
  tone: 'danger' | 'warning' | 'info';
  icon: string;
  title: string;
  detail: string;
  targetTab: 'assets' | 'inventory' | 'parties' | 'invoices' | 'audit';
}

export function computeSmartRiskAlerts(params: {
  cheques: ChequeItem[];
  inventory: InventoryItem[];
  invoices: InvoiceRecord[];
  parties?: PartyRecord[];
  bankTxs?: BankTransaction[];
}): SmartRiskAlert[] {
  const { cheques, inventory, invoices, parties = [], bankTxs = [] } = params;
  const alerts: SmartRiskAlert[] = [];

  const bounced = cheques.filter((c) => c.status === 'برگشتی');
  if (bounced.length > 0) {
    alerts.push({
      id: 'risk-bounced',
      tone: 'danger',
      icon: 'money_off',
      title: `${toPersianDigits(bounced.length)} فقره چک برگشتی فعال`,
      detail: `نیاز به پیگیری حقوقی یا صدور سند برگشت چک (${bounced[0].party})`,
      targetTab: 'assets',
    });
  }

  const nearCheques = cheques.filter((c) => c.status === 'سررسید نزدیک');
  if (nearCheques.length > 0) {
    alerts.push({
      id: 'risk-near-cheques',
      tone: 'warning',
      icon: 'schedule',
      title: `${toPersianDigits(nearCheques.length)} فقره چک در آستانه سررسید`,
      detail: `اولین سررسید: ${nearCheques[0].dueDate} — ${nearCheques[0].party}`,
      targetTab: 'assets',
    });
  }

  const lowStock = inventory.filter((i) => i.qtyOnHand <= i.reorderPoint);
  if (lowStock.length > 0) {
    alerts.push({
      id: 'risk-low-stock',
      tone: 'warning',
      icon: 'inventory_2',
      title: `${toPersianDigits(lowStock.length)} قلم کالا زیر نقطه سفارش`,
      detail: `${lowStock[0].name} (موجودی ${toPersianDigits(lowStock[0].qtyOnHand)} ${lowStock[0].unit})`,
      targetTab: 'inventory',
    });
  }

  const overCreditParties = parties.filter((p) => {
    if (p.creditLimit <= 0) return false;
    const openBal = invoices
      .filter((i) => i.partyName === p.name && i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
      .reduce((s, i) => s + i.creditAmount, 0);
    return openBal > p.creditLimit;
  });
  if (overCreditParties.length > 0) {
    alerts.push({
      id: 'risk-over-credit',
      tone: 'danger',
      icon: 'credit_card_off',
      title: `${toPersianDigits(overCreditParties.length)} مشتری با بدهی بیش از سقف اعتبار`,
      detail: `مشتری اول: ${overCreditParties[0].name}`,
      targetTab: 'parties',
    });
  }

  const overdueInvs = invoices.filter(
    (i) => i.status !== 'تسویه شده' && i.status !== 'ابطال‌شده' && i.daysOverdue > 0
  );
  if (overdueInvs.length > 0) {
    alerts.push({
      id: 'risk-overdue-inv',
      tone: 'info',
      icon: 'receipt_long',
      title: `${toPersianDigits(overdueInvs.length)} فاکتور باز سررسیدگذشته`,
      detail: `بیشترین تاخیر: ${toPersianDigits(Math.max(...overdueInvs.map((i) => getInvoiceDaysOverdue(i.dueDate) ?? 0)))} روز`,
      targetTab: 'invoices',
    });
  }

  const unreconciled = bankTxs.filter((b) => !b.reconciled).length;
  if (unreconciled > 0) {
    alerts.push({
      id: 'risk-bank-unrecon',
      tone: 'info',
      icon: 'account_balance',
      title: `${toPersianDigits(unreconciled)} تراکنش بانکی تطبیق‌نشده`,
      detail: 'برای تطبیق هوشمند و صدور سند کارمزد به بخش خزانه مراجعه کنید.',
      targetTab: 'assets',
    });
  }

  return alerts;
}

export async function hashOperatorPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`bh-pin-v1:${clean}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb-${(h >>> 0).toString(16)}`;
}

export function buildCommissionSettlementJournal(params: {
  brokerName: string;
  amountIrr: number;
  ratePct: number;
  docNumber: string;
  date?: string;
}): JournalEntry {
  const { brokerName, amountIrr, ratePct, docNumber, date } = params;
  const amt = Math.max(0, Math.round(amountIrr));
  const desc = `تسویه پورسانت فروش واسطه/بازاریاب: ${brokerName} (نرخ ${toPersianDigits(ratePct)}٪)`;
  const { lines, total } = normalizeBalancedLines([
    {
      accountCode: '70403',
      accountName: 'هزینه پورسانت و کارمزد فروش',
      partyName: brokerName,
      description: desc,
      debit: amt,
      credit: 0,
    },
    {
      accountCode: '10201',
      accountName: 'بانک و خزانه',
      partyName: brokerName,
      description: desc,
      debit: 0,
      credit: amt,
    },
  ]);
  return {
    id: `j-comm-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: '70403',
    accountName: 'هزینه پورسانت و کارمزد فروش',
    partyName: brokerName,
    costCenter: 'فروش تهران',
    voucherType: 'خزانه‌داری',
    debit: total,
    credit: total,
    status: 'قطعی',
    lineItems: lines,
  };
}

export function buildSubcontractFeeJournal(params: {
  job: {
    orderNumber: string;
    contractorName: string;
    processType: string;
    outputWeightKg: number;
    wagePerKgIrr: number;
  };
  docNumber: string;
  date?: string;
}): JournalEntry {
  const { job, docNumber, date } = params;
  const amt = Math.max(0, Math.round(job.outputWeightKg * job.wagePerKgIrr));
  const desc = `ثبت هزینه کارمزد برون‌سپاری ${job.orderNumber} (${job.processType} — ${job.contractorName}، ${toPersianDigits(job.outputWeightKg)} ک‌گ)`;
  const { lines, total } = normalizeBalancedLines([
    {
      accountCode: '70203',
      accountName: 'هزینه دستمزد و خدمات تولید کارمزدی',
      partyName: job.contractorName,
      description: desc,
      debit: amt,
      credit: 0,
    },
    {
      accountCode: '30101',
      accountName: 'حساب‌های پرداختنی پیمانکاران',
      partyName: job.contractorName,
      description: desc,
      debit: 0,
      credit: amt,
    },
  ]);
  return {
    id: `j-sub-${job.orderNumber}-${Date.now()}`,
    docNumber,
    date: date || getTodayShamsi(),
    description: desc,
    accountCode: '70203',
    accountName: 'هزینه دستمزد و خدمات تولید کارمزدی',
    partyName: job.contractorName,
    costCenter: 'تولید و کارمزد',
    voucherType: 'عمومی',
    debit: total,
    credit: total,
    status: 'قطعی',
    reference: job.orderNumber,
    lineItems: lines,
  };
}

export function computeLiveCostCenterActuals(
  costCenters: Array<{ id: string; code: string; name: string; monthlyBudgetIrr: number; actualExpenseIrr: number }>,
  journals: JournalEntry[]
): Record<string, { liveExpenseIrr: number; journalCount: number; variancePct: number }> {
  const result: Record<string, { liveExpenseIrr: number; journalCount: number; variancePct: number }> = {};
  for (const cc of costCenters) {
    const keyName = cc.name.trim().toLowerCase();
    const keyCode = cc.code.trim().toLowerCase();
    let expenseSum = 0;
    let journalCount = 0;

    for (const j of journals) {
      const jc = (j.costCenter ?? '').trim().toLowerCase();
      const matched = jc && (jc === keyName || jc === keyCode || jc.includes(keyName) || keyName.includes(jc));
      if (!matched) continue;
      journalCount += 1;
      if (j.lineItems && j.lineItems.length > 0) {
        let lineExp = 0;
        for (const li of j.lineItems) {
          if (li.accountCode.startsWith('7')) {
            lineExp += li.debit - li.credit;
          }
        }
        expenseSum += lineExp > 0 ? lineExp : 0;
      } else if (j.accountCode.startsWith('7')) {
        expenseSum += j.debit - j.credit;
      }
    }

    const liveExpenseIrr = expenseSum > 0 ? Math.round(expenseSum) : Math.max(0, cc.actualExpenseIrr);
    const budget = Math.max(1, cc.monthlyBudgetIrr);
    const variancePct = Math.round(((liveExpenseIrr - budget) / budget) * 100);
    result[cc.id] = { liveExpenseIrr, journalCount, variancePct };
  }
  return result;
}

export function buildAssetDisposalJournal(params: {
  asset: {
    id: string;
    code: string;
    name: string;
    cost: number;
    accumulatedDepreciation: number;
  };
  disposalKind: 'sale' | 'scrap';
  proceedsIrr: number;
  docNumber: string;
  date?: string;
}): {
  journal: JournalEntry;
  bookValueIrr: number;
  gainLossIrr: number;
} {
  const { asset, disposalKind, proceedsIrr, docNumber, date } = params;
  const cost = Math.max(0, Math.round(asset.cost));
  const accum = Math.min(cost, Math.max(0, Math.round(asset.accumulatedDepreciation)));
  const bookValueIrr = cost - accum;
  const proceeds = disposalKind === 'sale' ? Math.max(0, Math.round(proceedsIrr)) : 0;
  const gainLossIrr = proceeds - bookValueIrr;

  const desc =
    disposalKind === 'sale'
      ? `فروش و خروج دارایی ثابت ${asset.code} — ${asset.name} (${gainLossIrr >= 0 ? 'سود واگذاری' : 'زیان واگذاری'})`
      : `اسقاط و خارج از رده کردن دارایی ثابت ${asset.code} — ${asset.name}`;

  const rawLines: NonNullable<JournalEntry['lineItems']> = [];
  if (proceeds > 0) {
    rawLines.push({
      accountCode: '10201',
      accountName: 'بانک و خزانه',
      description: desc,
      debit: proceeds,
      credit: 0,
    });
  }
  if (accum > 0) {
    rawLines.push({
      accountCode: '20199',
      accountName: 'استهلاک انباشته دارایی‌های ثابت',
      description: desc,
      debit: accum,
      credit: 0,
    });
  }
  if (gainLossIrr < 0) {
    rawLines.push({
      accountCode: '70408',
      accountName: 'زیان فروش و اسقاط دارایی‌های ثابت',
      description: desc,
      debit: Math.abs(gainLossIrr),
      credit: 0,
    });
  }
  if (cost > 0) {
    rawLines.push({
      accountCode: '10601',
      accountName: 'دارایی‌های ثابت مشهود',
      description: desc,
      debit: 0,
      credit: cost,
    });
  }
  if (gainLossIrr > 0) {
    rawLines.push({
      accountCode: '60208',
      accountName: 'سود فروش دارایی‌های ثابت',
      description: desc,
      debit: 0,
      credit: gainLossIrr,
    });
  }

  const { lines, total } = normalizeBalancedLines(rawLines);
  return {
    bookValueIrr,
    gainLossIrr,
    journal: {
      id: `j-disp-${asset.code}-${Date.now()}`,
      docNumber,
      date: date || getTodayShamsi(),
      description: desc,
      accountCode: '10601',
      accountName: 'دارایی‌های ثابت مشهود',
      voucherType: 'عمومی',
      debit: total,
      credit: total,
      status: 'قطعی',
      reference: asset.code,
      lineItems: lines,
    },
  };
}
