import React, { useEffect, useState } from 'react';
import { toPersianDigits } from '../data/accountingData';

interface MobileTableStatusBarProps {
  count: number;
  label?: string;
}

export const MobileTableStatusBar: React.FC<MobileTableStatusBarProps> = ({
  count,
  label = 'ردیف',
}) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let rafId = 0;
    const update = () => {
      rafId = 0;
      const next = window.scrollY > 280;
      setVisible((prev) => (prev === next ? prev : next));
    };
    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  if (!visible) return null;

  return (
    <div className="md:hidden fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-30 flex justify-center pointer-events-none no-print">
      <div className="pointer-events-auto inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-slate-900/90 dark:bg-slate-100/95 text-white dark:text-slate-900 shadow-lg backdrop-blur-md text-[11px] font-semibold">
        <span className="tabular-nums">
          {toPersianDigits(count)} {label}
        </span>
        <span className="w-px h-3 bg-white/25 dark:bg-slate-900/20" aria-hidden="true" />
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="inline-flex items-center gap-0.5 font-bold cursor-pointer"
        >
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
            arrow_upward
          </span>
          <span>بالا</span>
        </button>
      </div>
    </div>
  );
};
