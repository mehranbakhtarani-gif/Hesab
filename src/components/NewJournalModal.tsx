import React, { useEffect, useState } from 'react';
import {
  COST_CENTERS,
  formatMillionsLtr,
  formatRial,
  parseNumericInput,
  toPersianDigits,
} from '../data/accountingData';
import { CostCenter, JournalEntry } from '../types';

interface NewJournalModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (entry: Omit<JournalEntry, 'id'>) => void;
  nextSequenceNumber: number;
}

const DEBIT_ACCOUNTS = [
  { code: '۱۰۲۰۱', title: 'بانک ملت جاری مرکزی' },
  { code: '۱۰۴۰۱', title: 'حساب‌های دریافتنی تجاری' },
  { code: '۱۰۱۰۱', title: 'صندوق مرکزی' },
  { code: '۷۰۱۰۱', title: 'بهای تمام‌شده و هزینه‌ها' },
];

const CREDIT_ACCOUNTS = [
  { code: '۶۰۱۰۱', title: 'درآمد فروش و خدمات' },
  { code: '۳۰۱۰۱', title: 'بستانکاران تجاری' },
  { code: '۳۰۲۰۱', title: 'اسناد پرداختنی صیادی' },
  { code: '۱۰۲۰۱', title: 'بانک ملت جاری مرکزی' },
];

export const NewJournalModal: React.FC<NewJournalModalProps> = ({
  open,
  onClose,
  onSave,
  nextSequenceNumber,
}) => {
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('۲۵,۰۰۰,۰۰۰');
  const [debitAcct, setDebitAcct] = useState(DEBIT_ACCOUNTS[0].code);
  const [creditAcct, setCreditAcct] = useState(CREDIT_ACCOUNTS[0].code);
  const [costCenter, setCostCenter] = useState<CostCenter>('central_warehouse');
  const [status, setStatus] = useState<'posted' | 'draft'>('posted');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setDescription('');
      setAmountInput('۲۵,۰۰۰,۰۰۰');
      setDebitAcct(DEBIT_ACCOUNTS[0].code);
      setCreditAcct(CREDIT_ACCOUNTS[0].code);
      setCostCenter('central_warehouse');
      setStatus('posted');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const parsedAmount = parseNumericInput(amountInput);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setError('لطفاً شرح سند حسابداری را وارد کنید.');
      return;
    }
    if (parsedAmount <= 0) {
      setError('مبلغ سند باید بزرگ‌تر از صفر باشد.');
      return;
    }
    if (debitAcct === creditAcct) {
      setError('حساب بدهکار و بستانکار نمی‌تواند یکسان باشد.');
      return;
    }

    const drMeta = DEBIT_ACCOUNTS.find((a) => a.code === debitAcct) ?? DEBIT_ACCOUNTS[0];
    const crMeta = CREDIT_ACCOUNTS.find((a) => a.code === creditAcct) ?? CREDIT_ACCOUNTS[0];
    const mLabel = formatMillionsLtr(parsedAmount);

    onSave({
      date: '۱۴۰۴/۰۹/۲۹',
      description: description.trim(),
      debit: parsedAmount,
      credit: parsedAmount,
      status,
      costCenter,
      lines: [
        {
          accountCode: drMeta.code,
          accountTitle: drMeta.title,
          amount: `+${mLabel}`,
          side: 'BD',
          costCenter,
        },
        {
          accountCode: crMeta.code,
          accountTitle: crMeta.title,
          amount: `-${mLabel}`,
          side: 'BS',
          costCenter,
        },
      ],
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ثبت سند روزنامه جدید"
      className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <h3 className="font-title text-title-md text-on-surface">ثبت سند روزنامه جدید</h3>
            <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
              JV-1404-{String(nextSequenceNumber).padStart(4, '0')}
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
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant">شرح سند حسابداری</span>
            <input
              type="text"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setError('');
              }}
              placeholder="مثلاً: ثبت هزینه حمل کالا و ترخیص گمرکی"
              className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
            />
          </label>

          <div className="grid grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">حساب بدهکار (BD)</span>
              <select
                value={debitAcct}
                onChange={(e) => {
                  setDebitAcct(e.target.value);
                  setError('');
                }}
                className="px-gutter-sm py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
              >
                {DEBIT_ACCOUNTS.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} · {a.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">حساب بستانکار (BS)</span>
              <select
                value={creditAcct}
                onChange={(e) => {
                  setCreditAcct(e.target.value);
                  setError('');
                }}
                className="px-gutter-sm py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
              >
                {CREDIT_ACCOUNTS.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} · {a.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">مبلغ متوازن (ریال)</span>
              <input
                type="text"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setError('');
                }}
                className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">مرکز هزینه</span>
              <select
                value={costCenter}
                onChange={(e) => setCostCenter(e.target.value as CostCenter)}
                className="px-gutter-sm py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
              >
                {COST_CENTERS.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant">نوع ثبت در دفتر</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'posted' | 'draft')}
              className="px-gutter-sm py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
            >
              <option value="posted">ثبت قطعی</option>
              <option value="draft">پیش‌نویس</option>
            </select>
          </label>

          <div className="rounded-md bg-surface-container-low border border-outline-variant px-gutter-sm py-2 flex items-center justify-between">
            <span className="font-label text-label-sm text-on-surface-variant">وضعیت تراز آرتیکل‌ها:</span>
            <span className="font-label text-label-sm text-positive-text tabular-nums">
              {parsedAmount > 0 ? `${formatRial(parsedAmount)} ریال · متوازن` : toPersianDigits(0)}
            </span>
          </div>

          {error && <p className="font-label text-label-sm text-error">{error}</p>}

          <button
            type="submit"
            className="mt-gutter-xs w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm cursor-pointer hover:opacity-95 transition-opacity"
          >
            ثبت متوازن بدهکار / بستانکار
          </button>
        </form>
      </div>
    </div>
  );
};
