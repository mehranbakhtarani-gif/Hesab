import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
}

/**
 * 100% offline SVG QR code renderer backed by locally bundled `qrcode`.
 * Zero external requests, zero CDN dependencies.
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({ value, size = 216, className = '' }) => {
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [tooLarge, setTooLarge] = useState(false);

  useEffect(() => {
    let active = true;
    setTooLarge(false);
    setSvgMarkup('');
    if (!value) return;

    // QR codes comfortably encode up to ~2,200 bytes; longer SDP packets fall back to copy/paste cleanly
    if (value.length > 2200) {
      setTooLarge(true);
      return;
    }

    QRCode.toString(value, {
      type: 'svg',
      width: size,
      margin: 2,
      errorCorrectionLevel: 'L',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setTooLarge(true);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (!value) return null;

  if (tooLarge) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 p-3 text-center text-[11px] text-amber-800 dark:text-amber-200 ${className}`}
        style={{ minHeight: 120 }}
      >
        بسته اتصال طولانی‌تر از ظرفیت QR است؛ لطفاً از دکمه «کپی کد اتصال» استفاده کنید.
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center justify-center rounded-2xl bg-white p-2 border border-slate-200 shadow-sm ${className}`}
      style={{ width: size + 16, height: size + 16 }}
      aria-label="کد QR اتصال همگام‌سازی P2P"
    >
      {svgMarkup ? (
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`}
          alt="کد QR اتصال همگام‌سازی P2P"
          width={size}
          height={size}
          className="block w-full h-full"
        />
      ) : (
        <span className="text-[11px] text-slate-500">در حال تولید QR...</span>
      )}
    </div>
  );
};
