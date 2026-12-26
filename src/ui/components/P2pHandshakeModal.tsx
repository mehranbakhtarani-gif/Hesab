import React, { useState } from 'react';
import { Check, Copy, Link2, RefreshCw, Wifi, X } from 'lucide-react';
import { getSyncDeviceInfo, type P2pSessionPhase, type P2pSyncResult } from '../../core/sync/types';
import { QrCodeSvg } from './QrCodeSvg';

interface P2pHandshakeModalProps {
  open: boolean;
  localDeviceLabel: string;
  phase: P2pSessionPhase;
  lastError: string | null;
  lastResult: P2pSyncResult | null;
  onCreateOffer: () => Promise<string>;
  onAcceptOfferCreateAnswer: (offerCode: string) => Promise<string>;
  onAcceptAnswer: (answerCode: string) => Promise<void>;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

const PHASE_LABELS: Record<P2pSessionPhase, string> = {
  idle: 'آماده شروع اتصال',
  creating_offer: 'در حال ساخت کد پیشنهاد اتصال...',
  awaiting_answer: 'منتظر دریافت کد پاسخ از دستگاه مقابل',
  creating_answer: 'در حال تولید کد پاسخ اتصال...',
  connecting: 'در حال برقراری ارتباط مستقیم محلی (LAN)...',
  connected: 'اتصال برقرار شد — آماده تبادل تغییرات',
  syncing: 'در حال تبادل و ادغام بدون تعارض...',
  completed: 'همگام‌سازی P2P با موفقیت تکمیل شد',
  error: 'خطا در اتصال مستقیم P2P',
};

export const P2pHandshakeModal: React.FC<P2pHandshakeModalProps> = ({
  open,
  localDeviceLabel,
  phase,
  lastError,
  lastResult,
  onCreateOffer,
  onAcceptOfferCreateAnswer,
  onAcceptAnswer,
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'host' | 'join'>('host');
  const [offerCode, setOfferCode] = useState('');
  const [answerCode, setAnswerCode] = useState('');
  const [inputOffer, setInputOffer] = useState('');
  const [inputAnswer, setInputAnswer] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'offer' | 'answer' | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleCopy = async (text: string, kind: 'offer' | 'answer') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      onNotify?.('کد اتصال کپی شد.');
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      onNotify?.('کپی خودکار انجام نشد؛ متن داخل کادر را دستی کپی کنید.');
    }
  };

  const handleGenerateOffer = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      const code = await onCreateOffer();
      setOfferCode(code);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'خطا در ساخت کد پیشنهاد اتصال');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyOffer = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      const code = await onAcceptOfferCreateAnswer(inputOffer);
      setAnswerCode(code);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'کد پیشنهاد نامعتبر است');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyAnswer = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      await onAcceptAnswer(inputAnswer);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'کد پاسخ نامعتبر است');
    } finally {
      setBusy(false);
    }
  };

  const displayedError = localError || lastError;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="همگام‌سازی مستقیم P2P بین دو دستگاه"
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        dir="rtl"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-5 shadow-2xl space-y-4 text-[12px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-light-on-surface dark:text-dark-on-surface">
              <Wifi className="w-4 h-4 text-emerald-600" />
              همگام‌سازی مستقیم P2P (بدون نیاز به اینترنت بین‌الملل)
            </h3>
            <p className="text-[11px] text-light-on-surface-variant mt-1">
              دستگاه فعلی: <strong className="text-light-on-surface dark:text-dark-on-surface">{localDeviceLabel}</strong> — فقط روی وای‌فای/شبکه محلی یا اینترانت ملی
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Bar */}
        <div
          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] font-semibold border ${
            phase === 'completed'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : phase === 'error'
                ? 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300'
                : 'bg-sky-500/10 border-sky-500/25 text-sky-800 dark:text-sky-200'
          }`}
        >
          {phase === 'syncing' || phase === 'connecting' ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Link2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{PHASE_LABELS[phase]}</span>
        </div>

        {displayedError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
            {displayedError}
          </div>
        )}

        {phase === 'completed' && lastResult && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 space-y-1 text-[11px]">
            <div className="font-bold text-emerald-800 dark:text-emerald-200">
              تبادل با «{getSyncDeviceInfo(lastResult.remoteDeviceId).labelFa}» کامل شد
            </div>
            <div className="text-light-on-surface-variant">
              ارسال‌شده: {lastResult.sentOpsCount} عملیات · دریافت‌شده: {lastResult.receivedOpsCount} · ادغام جدید:{' '}
              {lastResult.addedOpsCount} · رکورد به‌روز‌شده: {lastResult.recordsUpdated} · تکراری نادیده:{' '}
              {lastResult.duplicatesSkipped}
            </div>
          </div>
        )}

        {/* Role Selector Tabs */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-1">
          <button
            type="button"
            onClick={() => {
              setTab('host');
              setLocalError(null);
            }}
            className={`py-2 px-3 rounded-lg font-bold text-[11.5px] cursor-pointer transition ${
              tab === 'host'
                ? 'bg-white dark:bg-dark-surface-container-low shadow-sm text-light-primary dark:text-dark-primary'
                : 'text-light-on-surface-variant'
            }`}
          >
            ۱. شروع اتصال (ساخت کد / QR)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('join');
              setLocalError(null);
            }}
            className={`py-2 px-3 rounded-lg font-bold text-[11.5px] cursor-pointer transition ${
              tab === 'join'
                ? 'bg-white dark:bg-dark-surface-container-low shadow-sm text-light-primary dark:text-dark-primary'
                : 'text-light-on-surface-variant'
            }`}
          >
            ۲. پاسخ به دستگاه مقابل
          </button>
        </div>

        {tab === 'host' ? (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateOffer}
              className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {offerCode ? 'تولید دوباره کد پیشنهاد اتصال' : 'تولید کد پیشنهاد اتصال (Offer)'}
            </button>

            {offerCode && (
              <div className="space-y-2.5 rounded-xl border border-light-outline-variant p-3 bg-light-surface-container-low/50 dark:bg-dark-surface-container/50">
                <div className="flex justify-center">
                  <QrCodeSvg value={offerCode} size={184} />
                </div>
                <textarea
                  readOnly
                  dir="ltr"
                  rows={3}
                  value={offerCode}
                  className="w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container-low p-2 text-[10px] font-mono"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(offerCode, 'offer')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-bold cursor-pointer"
                >
                  {copied === 'offer' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'offer' ? 'کپی شد' : 'کپی کد پیشنهاد'}
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block font-semibold text-[11px]">
                کد پاسخ (Answer) دریافت‌شده از دستگاه دوم را اینجا وارد کنید:
              </label>
              <textarea
                dir="ltr"
                rows={3}
                value={inputAnswer}
                onChange={(e) => setInputAnswer(e.target.value)}
                placeholder="BH1...."
                className="w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container-low p-2 text-[10.5px] font-mono"
              />
              <button
                type="button"
                disabled={busy || !offerCode || !inputAnswer.trim()}
                onClick={handleApplyAnswer}
                className="w-full py-2 rounded-xl bg-light-primary text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                اتصال و شروع همگام‌سازی خودکار
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="block font-semibold text-[11px]">
                کد پیشنهاد (Offer) دستگاه اول را اینجا Paste کنید:
              </label>
              <textarea
                dir="ltr"
                rows={3}
                value={inputOffer}
                onChange={(e) => setInputOffer(e.target.value)}
                placeholder="BH1...."
                className="w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container-low p-2 text-[10.5px] font-mono"
              />
              <button
                type="button"
                disabled={busy || !inputOffer.trim()}
                onClick={handleApplyOffer}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                تولید کد پاسخ (Answer)
              </button>
            </div>

            {answerCode && (
              <div className="space-y-2.5 rounded-xl border border-light-outline-variant p-3 bg-light-surface-container-low/50 dark:bg-dark-surface-container/50">
                <div className="flex justify-center">
                  <QrCodeSvg value={answerCode} size={184} />
                </div>
                <textarea
                  readOnly
                  dir="ltr"
                  rows={3}
                  value={answerCode}
                  className="w-full rounded-lg border border-light-outline-variant bg-white dark:bg-dark-surface-container-low p-2 text-[10px] font-mono"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(answerCode, 'answer')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-bold cursor-pointer"
                >
                  {copied === 'answer' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'answer' ? 'کپی شد' : 'کپی کد پاسخ برای ارسال به دستگاه اول'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
