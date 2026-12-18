import React, { useRef, useState } from 'react';
import { ViewportPopover } from './ViewportPopover';

export interface MoreActionItem {
  id: string;
  label: string;
  icon?: string;
  description?: string;
  disabled?: boolean;
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger';
  onClick: () => void;
}

interface MoreActionsMenuProps {
  label?: string;
  icon?: string;
  items: MoreActionItem[];
  footer?: React.ReactNode;
  preferredAlign?: 'start' | 'end';
  ariaLabel?: string;
}

/**
 * Compact progressive-disclosure action menu that keeps workspace card headers
 * clean while preserving quick 1-click access to secondary tools and exports.
 */
export const MoreActionsMenu: React.FC<MoreActionsMenuProps> = ({
  label = 'سایر عملیات',
  icon = 'more_horiz',
  items,
  footer,
  preferredAlign = 'end',
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);

  const toneClass = (tone: MoreActionItem['tone']) => {
    switch (tone) {
      case 'primary':
        return 'text-light-primary dark:text-dark-primary';
      case 'success':
        return 'text-emerald-700 dark:text-emerald-300';
      case 'warning':
        return 'text-amber-700 dark:text-amber-300';
      case 'danger':
        return 'text-rose-700 dark:text-rose-300';
      default:
        return 'text-light-on-surface dark:text-dark-on-surface';
    }
  };

  return (
    <div ref={triggerRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={ariaLabel ?? label}
        className="inline-flex items-center gap-1 px-2.5 min-h-[36px] md:min-h-0 md:py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-medium text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/50 cursor-pointer whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
          {icon}
        </span>
        <span>{label}</span>
        <span className="material-symbols-outlined text-[14px] text-light-on-surface-variant" aria-hidden="true">
          {open ? 'expand_less' : 'expand_more'}
        </span>
      </button>

      {open && (
        <ViewportPopover
          preferredAlign={preferredAlign}
          gap={6}
          role="menu"
          ariaLabel={ariaLabel ?? label}
          closeOutsideRef={triggerRef}
          onClose={() => setOpen(false)}
          className="top-full w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-1.5 z-50 flex flex-col gap-0.5 text-[12px]"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className={`w-full text-right px-2.5 py-2 min-h-[40px] md:min-h-0 rounded-xl flex items-center gap-2 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors ${toneClass(
                item.tone
              )}`}
            >
              {item.icon && (
                <span className="material-symbols-outlined text-[17px] shrink-0 opacity-85" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              <span className="flex flex-col min-w-0 flex-1">
                <span className="font-semibold truncate">{item.label}</span>
                {item.description && (
                  <span className="text-[10.5px] font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {item.description}
                  </span>
                )}
              </span>
            </button>
          ))}
          {footer && (
            <div className="mt-1 pt-1.5 px-1.5 pb-1 border-t border-light-outline-variant dark:border-dark-outline-variant">
              {footer}
            </div>
          )}
        </ViewportPopover>
      )}
    </div>
  );
};
