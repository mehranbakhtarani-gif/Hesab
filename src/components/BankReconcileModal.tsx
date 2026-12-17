import React, { useMemo, useState } from 'react';
import {
  SAMPLE_BANK_CSV,
  formatRial,
  matchBankTransactions,
  parseBankStatementCsv,
  toPersianDigits,
} from '../data/accountingData';
import { InvoiceItem } from '../types';

interface BankReconcileModalProps {
  open: boolean;
  onClose: () => void;
  invoices: InvoiceItem[];
  onApplyMatches: (invoiceIds: string[]) => void;
}

export const BankReconcileModal: React.FC<BankReconcileModalProps> = ({
  open,
  onClose,
  invoices,
  onApplyMatches,
}) => {
  const [csvText, setCsvText] = useState<string>(SAMPLE_BANK_CSV);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(() => new Set());
  const [initialized, setInitialized] = useState(false);

  const matches = useMemo(() => {
    const txs = parseBankStatementCsv(csvText);
    return matchBankTransactions(txs, invoices);
  }, [csvText, invoices]);

  const matchedRows = useMemo(
    () => matches.filter((m) => m.matchedInvoice !== null),
    [matches]
  );

  // Auto-select exact matches on first compute
  React.useEffect(() => {
    if (open && !initialized) {
      const next = new Set<string>();
      matches.forEach((m) => {
        if (m.matchedInvoice) next.add(m.matchedInvoice.id);
      });
      setSelectedInvoiceIds(next);
      setInitialized(true);
    }
    if (!open && initialized) {
      setInitialized(false);
    }
  }, [open, initialized, matches]);

  if (!open) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setInitialized(false);
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const toggleSelection = (invId: string) => {
    setSelectedInvoiceIds((prev) => {
      const next = new Set(prev);
      if (next.has(invId)) next.delete(invId);
      else next.add(invId);
      return next;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تطبیق خودکار صورت‌حساب بانکی CSV"
      className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/40 backdrop-blur-sm no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto">
        <header className="flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <h3 className="font-title text-title-md text-on-surface">
              تطبیق خودکار صورت‌حساب بانکی (CSV)
            </h3>
            <span className="font-label text-label-sm text-on-surface-variant">
              بارگذاری فایل گردش بانک ملت و تطبیق خودکار با فاکتورهای باز دریافتنی / پرداختنی
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm cursor-pointer hover:bg-surface-container">
            <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
              upload_file
            </span>
            انتخاب فایل CSV بانک
            <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => {
              setCsvText(SAMPLE_BANK_CSV);
              setInitialized(false);
            }}
            className="px-gutter-sm py-1.5 rounded-md bg-surface-container-low border border-outline-variant font-label text-label-sm text-tertiary cursor-pointer hover:bg-surface-container"
          >
            بارگذاری نمونه بانک ملت
          </button>
        </div>

        <textarea
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          rows={4}
          dir="rtl"
          aria-label="متن صورتحساب بانکی CSV"
          className="w-full rounded-md bg-surface-container-low border border-outline-variant p-gutter-sm font-mono text-mono-sm text-on-surface"
        />

        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-title text-title-sm text-on-surface">
              نتایج تطبیق هوشمند ({toPersianDigits(matchedRows.length)} تطبیق یافت شد)
            </span>
            <span className="font-label text-label-sm text-positive-text">
              {toPersianDigits(selectedInvoiceIds.size)} ردیف انتخاب‌شده برای تسویه
            </span>
          </div>

          <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
            {matches.map((m) => {
              const inv = m.matchedInvoice;
              const isChecked = inv ? selectedInvoiceIds.has(inv.id) : false;
              return (
                <div
                  key={m.transaction.id}
                  className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-sm flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {inv ? (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelection(inv.id)}
                        aria-label={`انتخاب فاکتور ${inv.docNumber}`}
                        className="w-4 h-4 accent-primary rounded cursor-pointer"
                      />
                    ) : (
                      <span className="w-4 h-4 rounded-full bg-surface-container-highest inline-block shrink-0" />
                    )}
                    <div className="flex flex-col min-w-0">
                      <span className="font-body text-body-sm text-on-surface truncate">
                        {m.transaction.description}
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant">
                        {m.transaction.date} · {m.transaction.reference}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                    <span className="font-title text-title-sm text-on-surface tabular-nums">
                      {formatRial(m.transaction.amount)} ریال
                    </span>
                    {inv ? (
                      <span className="inline-flex px-1.5 py-0.5 rounded-sm bg-success-container text-on-success-container font-label text-label-sm">
                        تطبیق با {inv.docNumber}
                      </span>
                    ) : (
                      <span className="inline-flex px-1.5 py-0.5 rounded-sm bg-surface-container text-on-surface-variant font-label text-label-sm">
                        نیازمند بررسی دستی
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <footer className="flex items-center justify-end gap-gutter-xs pt-gutter-xs border-t border-outline-variant">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm cursor-pointer"
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={selectedInvoiceIds.size === 0}
            onClick={() => {
              onApplyMatches(Array.from(selectedInvoiceIds));
              onClose();
            }}
            className="px-gutter-md py-2 rounded-md bg-primary text-on-primary font-label text-label-sm shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            ثبت تطبیق و تسویه دسته‌ای ({toPersianDigits(selectedInvoiceIds.size)})
          </button>
        </footer>
      </div>
    </div>
  );
};
