import React, { useLayoutEffect, useRef } from 'react';

interface ViewportPopoverProps {
  children: React.ReactNode;
  className?: string;
  preferredAlign?: 'start' | 'end';
  placement?: 'bottom' | 'top';
  gap?: number;
  margin?: number;
  role?: React.AriaRole;
  ariaLabel?: string;
  onClose?: () => void;
  closeOutsideRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Renders an absolutely positioned popover/dropdown that automatically flips
 * and clamps inside the visible viewport on every screen size (RTL & LTR)
 * without interfering with CSS transform entrance animations.
 */
export const ViewportPopover: React.FC<ViewportPopoverProps> = ({
  children,
  className = '',
  preferredAlign = 'end',
  placement = 'bottom',
  gap = 6,
  margin = 12,
  role,
  ariaLabel,
  onClose,
  closeOutsideRef,
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const updatePosition = () => {
      const parent = el.offsetParent as HTMLElement | null;
      if (!parent) return;

      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = document.documentElement.clientHeight || window.innerHeight;
      const parentRect = parent.getBoundingClientRect();
      const isRtl = getComputedStyle(el).direction === 'rtl';

      // Cap width before measuring so narrow mobile screens wrap properly
      const safeMaxW = Math.max(180, vw - margin * 2);
      el.style.maxWidth = `${safeMaxW}px`;

      // Measure unscaled layout size (ignores keyframe scale transform)
      const width = Math.min(el.offsetWidth || 0, safeMaxW);
      const rawHeight = el.scrollHeight || el.offsetHeight || 0;

      // Compute horizontal position candidates in viewport coordinates
      const startLeft = isRtl ? parentRect.right - width : parentRect.left;
      const endLeft = isRtl ? parentRect.left : parentRect.right - width;

      const overflowAmount = (left: number) =>
        Math.max(0, margin - left) + Math.max(0, left + width - (vw - margin));

      const preferredLeft = preferredAlign === 'start' ? startLeft : endLeft;
      const alternateLeft = preferredAlign === 'start' ? endLeft : startLeft;

      let chosenLeft =
        overflowAmount(preferredLeft) <= overflowAmount(alternateLeft)
          ? preferredLeft
          : alternateLeft;

      // Strictly clamp inside [margin, vw - width - margin]
      chosenLeft = Math.max(margin, Math.min(chosenLeft, vw - width - margin));

      el.style.left = `${chosenLeft - parentRect.left}px`;
      el.style.right = 'auto';

      // Compute vertical flip / max-height clamping
      const spaceBelow = Math.max(0, vh - parentRect.bottom - margin - gap);
      const spaceAbove = Math.max(0, parentRect.top - margin - gap);

      const useTop =
        placement === 'top'
          ? !(rawHeight > spaceAbove && spaceBelow > spaceAbove)
          : rawHeight > spaceBelow && spaceAbove > spaceBelow;

      const availableH = Math.max(140, useTop ? spaceAbove : spaceBelow);

      if (useTop) {
        el.style.top = 'auto';
        el.style.bottom = '100%';
        el.style.marginTop = '0px';
        el.style.marginBottom = `${gap}px`;
      } else {
        el.style.top = '100%';
        el.style.bottom = 'auto';
        el.style.marginBottom = '0px';
        el.style.marginTop = `${gap}px`;
      }

      if (rawHeight > availableH) {
        el.style.maxHeight = `${availableH}px`;
        el.style.overflowY = 'auto';
      } else {
        el.style.maxHeight = '';
      }
    };

    updatePosition();

    const onScroll = (e: Event) => {
      if (e.target instanceof Node && el.contains(e.target)) return;
      updatePosition();
    };
    const rafId = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [preferredAlign, placement, gap, margin]);

  useLayoutEffect(() => {
    if (!onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (closeOutsideRef?.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    if (closeOutsideRef) {
      document.addEventListener('mousedown', onPointerDown);
    }
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (closeOutsideRef) {
        document.removeEventListener('mousedown', onPointerDown);
      }
    };
  }, [onClose, closeOutsideRef]);

  return (
    <div
      ref={ref}
      role={role}
      aria-label={ariaLabel}
      className={`absolute ${placement === 'top' ? 'animate-dropdown-up' : 'animate-dropdown'} ${className}`}
    >
      {children}
    </div>
  );
};
