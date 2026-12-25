import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, BookOpenCheck, Check, CloudOff, Eye, EyeOff, Laptop, LockKeyhole, Smartphone, Wifi, WifiOff } from 'lucide-react';
import {
  getSavedSharedDevice,
  isDeviceActivatedLocally,
  markDeviceActivatedLocally,
  loginSharedDevice,
  SHARED_DEVICE_OPTIONS,
  SharedDeviceId,
} from '../data/sharedSync';

interface LoginScreenProps {
  isOnline: boolean;
  onLoginSuccess: (deviceId: SharedDeviceId) => void;
  onContinueOffline: (deviceId: SharedDeviceId) => void;
}

export function LoginScreen({ isOnline, onLoginSuccess, onContinueOffline }: LoginScreenProps) {
  const [deviceId, setDeviceId] = useState<SharedDeviceId>(() => getSavedSharedDevice() ?? 'mehran_mobile');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canOpenOffline = useMemo(() => isDeviceActivatedLocally(deviceId), [deviceId]);

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await loginSharedDevice(deviceId, password);
      onLoginSuccess(deviceId);
    } catch (reason) {
      const failure = reason as Error & { status?: number; code?: string };
      const message = failure.code === 'SETUP_REQUIRED' || failure.status === 428
        ? 'فضای کاری مشترک هنوز راه‌اندازی نشده است. راه‌اندازی اولیه باید از مسیر امن مدیریتی انجام شود؛ ورود عادی از این صفحه این مرحله را انجام نمی‌دهد.'
        : reason instanceof Error ? reason.message : 'ورود انجام نشد.';
      setError(canOpenOffline
        ? `${message} می‌توانی فعلاً با اطلاعات ذخیره‌شده همین دستگاه ادامه بدهی.`
        : message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main dir="rtl" className="hesab-login-shell relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden px-4 py-8 text-slate-100">
      <div className="pointer-events-none absolute -top-32 -start-24 h-80 w-80 rounded-full bg-cyan-400/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-36 -end-24 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl" />

      <section className="relative z-10 w-full max-w-[420px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-300/20 bg-cyan-300/10 text-cyan-200 shadow-lg shadow-cyan-950/20">
            <BookOpenCheck size={27} strokeWidth={1.7} />
          </div>
          <div className="text-[11px] font-semibold tracking-[0.22em] text-cyan-200/75">BILLION · HESAB</div>
          <h1 className="mt-2 text-[26px] font-bold tracking-tight text-white">حساب</h1>
          <p className="mt-1.5 text-sm text-slate-400">فضای کاری مشترک شما</p>
        </div>

        <div className="rounded-[26px] border border-white/10 bg-slate-900/75 p-5 shadow-2xl shadow-black/25 backdrop-blur-xl sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">ورود به برنامه</h2>
              <p className="mt-1 text-xs text-slate-400">دستگاه خودت را انتخاب کن</p>
            </div>
            <div className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] ${isOnline ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-300'}`}>
              {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
              {isOnline ? 'اتصال شبکه' : 'بدون اینترنت'}
            </div>
          </div>

          <div className="space-y-2.5">
            {SHARED_DEVICE_OPTIONS.map((device) => {
              const selected = device.id === deviceId;
              const activated = isDeviceActivatedLocally(device.id);
              const DeviceIcon = device.platform === 'web' ? Laptop : Smartphone;
              return (
                <button
                  key={device.id}
                  type="button"
                  onClick={() => { setDeviceId(device.id); setError(''); }}
                  className={`flex min-h-[62px] w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-right transition-colors ${selected ? 'border-cyan-300/50 bg-cyan-300/10' : 'border-white/[0.08] bg-white/[0.025] hover:bg-white/[0.055]'}`}
                  aria-pressed={selected}
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${selected ? 'bg-cyan-300/15 text-cyan-200' : 'bg-slate-800 text-slate-400'}`}>
                    <DeviceIcon size={19} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-100">{device.label}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">{activated ? 'قبلاً روی این دستگاه فعال شده' : 'دستگاه ثبت‌شده'}</span>
                  </span>
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${selected ? 'border-cyan-200 bg-cyan-200 text-slate-950' : 'border-slate-600 text-transparent'}`}>
                    {selected && <Check size={12} strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleLogin} className="mt-5 space-y-3.5">
            <label htmlFor="hesab-shared-password" className="block text-xs font-medium text-slate-300">رمز عبور مشترک</label>
            <div className="relative">
              <LockKeyhole size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                id="hesab-shared-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="رمز عبور را وارد کن"
                className="h-12 w-full rounded-xl border border-white/10 bg-slate-950/70 pe-10 ps-11 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-300/50 focus:ring-2 focus:ring-cyan-300/10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'پنهان کردن رمز' : 'نمایش رمز'}
                className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-white/5 hover:text-slate-200"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {error && <p role="alert" className="rounded-xl border border-amber-300/15 bg-amber-300/[0.07] px-3 py-2.5 text-xs leading-6 text-amber-200">{error}</p>}

            <button
              type="submit"
              disabled={busy || !password.trim()}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-bold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? 'در حال ورود…' : 'ورود به حساب'}
              {!busy && <ArrowLeft size={16} />}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              markDeviceActivatedLocally(deviceId);
              onContinueOffline(deviceId);
            }}
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] text-sm font-medium text-slate-300 transition hover:bg-white/[0.07] hover:text-white"
          >
            <CloudOff size={16} />
            ادامه به‌صورت آفلاین
          </button>

          <div className="mt-5 border-t border-white/[0.07] pt-4 text-center">
            <p className="text-[11px] leading-6 text-slate-500">
              {canOpenOffline
                ? 'این دستگاه قبلاً فعال شده؛ اطلاعات محلی حتی بدون اینترنت در دسترس است.'
                : 'برای همگام‌سازی بین سه دستگاه، با اینترنت و رمز مشترک وارد شو. ادامه آفلاین فقط اطلاعات همین دستگاه را نگه می‌دارد.'}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-[10px] text-slate-600">
          <span>نسخه آفلاین‌محور</span>
          <span>·</span>
          <span>۳ دستگاه مجاز</span>
        </div>
      </section>
    </main>
  );
}
