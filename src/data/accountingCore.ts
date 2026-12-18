import {
  BankLoanRecord,
  BankTransaction,
  ChequeItem,
  CompanySettings,
  CurrencyUnit,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  LedgerStatus,
  NavTab,
  PartyRecord,
  TrialBalanceRow,
  WarehouseMovement,
} from '../types';
import {
  formatCompactRial,
  getTodayShamsi,
  INITIAL_JOURNAL_ENTRIES,
  INITIAL_TRIAL_BALANCE,
  normalizeDigitsToAscii,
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
}

export function applyInvoiceInventoryAndFifo(params: {
  invoice: InvoiceRecord;
  inventory: InventoryItem[];
  fifoLayers: FifoCostLayer[];
}): FifoInvoiceResult {
  const { invoice, inventory, fifoLayers } = params;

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
        .filter((l) => l.sku === targetSku && l.remainingQty > 0)
        .sort((a, b) =>
          normalizeDigitsToAscii(a.date).localeCompare(normalizeDigitsToAscii(b.date), 'en')
        );

      for (const layer of matchingLayers) {
        if (qtyRemainingToIssue <= 0) break;
        const take = Math.min(layer.remainingQty, qtyRemainingToIssue);
        layer.remainingQty -= take;
        qtyRemainingToIssue -= take;
        lineCogs += take * layer.unitCost;
      }

      // If requested qty exceeds tracked FIFO layers, value remainder at latest FIFO/fallback unit cost
      if (qtyRemainingToIssue > 0) {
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
      const unitCost =
        invoice.invoiceType === 'sale_return'
          ? invItem?.fifoUnitCost || Math.round(line.unitPrice * 0.78)
          : Math.round(line.unitPrice * (1 - (line.discountPct || 0) / 100));

      nextLayers.push({
        id: `fifo-${invoice.invoiceNumber}-${idx}-${Date.now()}`,
        sku: targetSku,
        productName: line.productName,
        warehouse: invoice.warehouse || invItem?.warehouse || 'انبار مرکزی FIFO',
        date: invoice.date || getTodayShamsi(),
        lotNumber: line.lotNumber || invItem?.lotNumber || `LOT-${String(Date.now()).slice(-4)}`,
        initialQty: line.quantity,
        remainingQty: line.quantity,
        unitCost,
        sourceDoc: invoice.invoiceNumber,
      });

      if (invoice.invoiceType === 'sale_return') {
        totalCogsIrr += Math.round(line.quantity * unitCost);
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
        unitCost,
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
    rawLines.push({
      accountCode: '10401',
      accountName: 'حساب‌های دریافتنی تجاری',
      description: `کاهش مانده بدهی مشتری بابت مرجوعی ${descPrefix}`,
      partyName: invoice.partyName,
      debit: 0,
      credit: invoice.amount,
    });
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
    rawLines.push({
      accountCode: '30101',
      accountName: 'حساب‌های پرداختنی تجاری',
      description: `کاهش بدهی تامین‌کننده بابت برگشت از خرید ${descPrefix}`,
      partyName: invoice.partyName,
      debit: invoice.amount,
      credit: 0,
    });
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

  const isPurchaseSide = invoice.invoiceType === 'purchase';
  const desc = `سند معکوس ابطال فاکتور ${invoice.invoiceNumber} — ${invoice.partyName}`;
  const lines = isPurchaseSide
    ? [
        {
          accountCode: '30101',
          accountName: 'حساب‌های پرداختنی تجاری',
          description: desc,
          partyName: invoice.partyName,
          debit: amount,
          credit: 0,
        },
        {
          accountCode: '10501',
          accountName: 'موجودی کالا (FIFO)',
          description: desc,
          debit: 0,
          credit: amount,
        },
      ]
    : [
        {
          accountCode: '60101',
          accountName: 'درآمد فروش کالا و خدمات',
          description: desc,
          partyName: invoice.partyName,
          debit: Math.max(0, invoice.amount - invoice.vatAmount),
          credit: 0,
        },
        ...(invoice.vatAmount > 0
          ? [
              {
                accountCode: '30401',
                accountName: 'مالیات بر ارزش افزوده فروش',
                description: desc,
                debit: invoice.vatAmount,
                credit: 0,
              },
            ]
          : []),
        {
          accountCode: '10401',
          accountName: 'حساب‌های دریافتنی تجاری',
          description: desc,
          partyName: invoice.partyName,
          debit: 0,
          credit: amount,
        },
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
    voucherType: isPurchaseSide ? 'خرید' : 'فروش',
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
  const sum = Math.round(cashIrr + bankIrr + chequeIrr);
  if (sum <= 0) return null;

  const isAp = invoice.invoiceType === 'purchase' || invoice.invoiceType === 'sale_return';
  const desc = `تسویه فاکتور ${invoice.invoiceNumber} — ${invoice.partyName}`;
  const rawLines: NonNullable<JournalEntry['lineItems']> = [];

  if (!isAp) {
    if (cashIrr > 0) {
      rawLines.push({
        accountCode: '10101',
        accountName: 'صندوق مرکزی',
        description: `دریافت نقدی ${desc}`,
        partyName: invoice.partyName,
        debit: cashIrr,
        credit: 0,
      });
    }
    if (bankIrr > 0) {
      rawLines.push({
        accountCode: '10201',
        accountName: 'بانک‌ها و خزانه',
        description: `دریافت کارتخوان/حواله ${desc}`,
        partyName: invoice.partyName,
        debit: bankIrr,
        credit: 0,
      });
    }
    if (chequeIrr > 0) {
      rawLines.push({
        accountCode: '10301',
        accountName: 'اسناد دریافتنی (چک صیادی)',
        description: `دریافت چک بابت ${desc}`,
        partyName: invoice.partyName,
        debit: chequeIrr,
        credit: 0,
      });
    }
    rawLines.push({
      accountCode: '10401',
      accountName: 'حساب‌های دریافتنی تجاری',
      description: desc,
      partyName: invoice.partyName,
      debit: 0,
      credit: sum,
    });
  } else {
    rawLines.push({
      accountCode: '30101',
      accountName: 'حساب‌های پرداختنی تجاری',
      description: desc,
      partyName: invoice.partyName,
      debit: sum,
      credit: 0,
    });
    if (cashIrr > 0) {
      rawLines.push({
        accountCode: '10101',
        accountName: 'صندوق مرکزی',
        description: `پرداخت نقدی ${desc}`,
        debit: 0,
        credit: cashIrr,
      });
    }
    if (bankIrr > 0) {
      rawLines.push({
        accountCode: '10201',
        accountName: 'بانک‌ها و خزانه',
        description: `پرداخت بانکی ${desc}`,
        debit: 0,
        credit: bankIrr,
      });
    }
    if (chequeIrr > 0) {
      rawLines.push({
        accountCode: '30201',
        accountName: 'اسناد پرداختنی (چک‌ها)',
        description: `صدور چک پرداختنی ${desc}`,
        debit: 0,
        credit: chequeIrr,
      });
    }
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
  options?: { includeDrafts?: boolean }
): TrialBalanceRow[] {
  const includeDrafts = options?.includeDrafts ?? true;
  const map = new Map<string, TrialBalanceRow>();

  // Clone base trial balance (already reflects initial opening + seeded 6 sample journals)
  for (const row of INITIAL_TRIAL_BALANCE) {
    map.set(row.code, { ...row });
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

  // Apply turnover deltas from all new/non-seed vouchers
  for (const j of journals) {
    if (SEED_JOURNAL_ID_SET.has(j.id)) continue;
    if (!includeDrafts && j.status === 'پیش‌نویس') continue;

    if (j.lineItems && j.lineItems.length > 0) {
      for (const line of j.lineItems) {
        addDelta(line.accountCode, line.accountName, line.debit, line.credit);
      }
    } else {
      addDelta(j.accountCode, j.accountName, j.debit, j.credit);
    }
  }

  // Compute exact closing debit/credit net balances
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

export interface ManualMovementFifoResult {
  updatedItem: InventoryItem;
  nextFifoLayers: FifoCostLayer[];
  movement: WarehouseMovement;
  totalValueDeltaIrr: number;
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
  const nextLayers = fifoLayers.map((l) => ({ ...l }));
  let totalValueDeltaIrr = Math.round(cleanQty * cleanCost);
  let effectiveUnitCost = cleanCost;

  if (type === 'ورود') {
    nextLayers.push({
      id: `fifo-wh-${item.sku}-${Date.now()}`,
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
    id: `m-${Date.now()}-${Math.floor(Math.random() * 999)}`,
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

