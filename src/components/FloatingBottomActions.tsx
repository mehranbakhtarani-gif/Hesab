import React, { useEffect, useRef, useState } from 'react';

interface FloatingBottomActionsProps {
  onOpenAi: () => void;
  onOpenNewInvoice: () => void;
  onOpenNewJournal: () => void;
  onOpenParties: () => void;
  canCreateInvoice?: boolean;
  canCreateJournal?: boolean;
  canCreateParty?: boolean;
}

export const FloatingBottomActions: React.FC<FloatingBottomActionsProps> = ({
  onOpenAi,
  onOpenNewInvoice,
  onOpenNewJournal,
  onOpenParties,
  canCreateInvoice = true,
  canCreateJournal = true,
  canCreateParty = true,
}) => {
  const [radialOpen, setRadialOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setRadialOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  return (
    <>
      {/* Bottom-Left: Radial Quick-Add Floating Menu */}
      <div className="fixed bottom-20 start-5 z-[80] no-print" ref={containerRef}>
        {(canCreateInvoice || canCreateJournal || canCreateParty) && radialOpen && (
          <div className="absolute bottom-16 start-0 flex flex-col items-start gap-2.5 animate-in fade-in zoom-in-95 duration-200">
            {/* Action 1: New Invoice */}
            {canCreateInvoice && <button
              type="button"
              onClick={() => {
                setRadialOpen(false);
                onOpenNewInvoice();
              }}
              title="صدور فاکتور فروش جدید"
              className="group inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant shadow-xl text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface hover:border-emerald-500 cursor-pointer transition-all"
            >
              <span className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow">
                <span className="material-symbols-outlined text-[18px]">point_of_sale</span>
              </span>
              <span className="whitespace-nowrap">فاکتور فروش جدید</span>
            </button>}

            {/* Action 2: New Journal Entry */}
            {canCreateJournal && <button
              type="button"
              onClick={() => {
                setRadialOpen(false);
                onOpenNewJournal();
              }}
              title="ثبت سند حسابداری جدید"
              className="group inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant shadow-xl text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface hover:border-light-tertiary cursor-pointer transition-all"
            >
              <span className="w-9 h-9 rounded-full bg-light-tertiary text-white flex items-center justify-center shrink-0 shadow">
                <span className="material-symbols-outlined text-[18px]">receipt_long</span>
              </span>
              <span className="whitespace-nowrap">ثبت سند حسابداری</span>
            </button>}

            {/* Action 3: New Party */}
            {canCreateParty && <button
              type="button"
              onClick={() => {
                setRadialOpen(false);
                onOpenParties();
              }}
              title="مدیریت طرف‌حساب‌ها"
              className="group inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant shadow-xl text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface hover:border-indigo-500 cursor-pointer transition-all"
            >
              <span className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow">
                <span className="material-symbols-outlined text-[18px]">person_add</span>
              </span>
              <span className="whitespace-nowrap">طرف‌حساب جدید</span>
            </button>}
          </div>
        )}

        {(canCreateInvoice || canCreateJournal || canCreateParty) && <button
          type="button"
          onClick={() => setRadialOpen((v) => !v)}
          aria-label="ثبت سند یا فاکتور جدید"
          title="ثبت سند و عملیات جدید"
          className={`w-12 h-12 rounded-full bg-light-primary dark:bg-dark-primary-container text-white shadow-2xl flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer border border-white/30 ${
            radialOpen ? 'rotate-45' : ''
          }`}
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
            add
          </span>
        </button>}
      </div>

      {/* Bottom-Right: Mascot AI Assistant Button ("دکمه عروسکی ماسکت") */}
      <div className="fixed bottom-20 end-5 z-[80] no-print">
        <button
          type="button"
          onClick={onOpenAi}
          aria-label="دستیار عروسکی ماسکت"
          title="دستیار هوشمند ماسکت - Ctrl+J"
          className="group inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-gradient-to-tr from-violet-600 via-purple-600 to-indigo-600 text-white shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer border-2 border-white/40"
        >
          <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0 shadow-inner">
            <span className="material-symbols-outlined text-[20px] animate-bounce" aria-hidden="true">
              smart_toy
            </span>
          </div>
          <div className="flex flex-col text-right">
            <span className="text-[12px] font-bold tracking-tight">ماسکت</span>
            <span className="text-[9.5px] text-white/80">هوش مصنوعی</span>
          </div>
        </button>
      </div>
    </>
  );
};
