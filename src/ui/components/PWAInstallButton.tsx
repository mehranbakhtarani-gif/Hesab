import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="نصب نسخه آفلاین بیلیون حساب"
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer shrink-0 ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>نصب اپلیکیشن</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="راهنمای نصب روی آیفون و آیپد"
          className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-low/80 px-2.5 py-1.5 text-[11px] font-bold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high/70 cursor-pointer shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          {!compact && <span>نصب روی iOS</span>}
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="راهنمای نصب بیلیون حساب روی آیفون و آیپد"
            className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-5 shadow-2xl text-start"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-bold text-light-on-surface dark:text-dark-on-surface">
                  نصب بیلیون حساب روی iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-full hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-on-surface-variant"
                  aria-label="بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-6 list-decimal ps-4">
                <li>
                  در نوار پایین مرورگر Safari روی دکمه{' '}
                  <span className="inline-flex items-center gap-1 font-bold text-light-on-surface dark:text-dark-on-surface">
                    Share <Share className="w-3 h-3 inline" />
                  </span>{' '}
                  بزنید.
                </li>
                <li>
                  منو را به پایین بکشید و گزینه{' '}
                  <strong className="text-light-on-surface dark:text-dark-on-surface">
                    Add to Home Screen
                  </strong>{' '}
                  را انتخاب کنید.
                </li>
                <li>
                  برنامه به‌صورت کاملاً آفلاین و تمام‌صفحه به صفحه اصلی اضافه می‌شود.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-xl bg-light-primary text-white py-2 text-xs font-bold hover:opacity-95 cursor-pointer"
              >
                متوجه شدم
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
