import { useState } from 'react';
import type { FormEvent } from 'react';
import { Cloud, LockKeyhole, X } from 'lucide-react';
import { loginSharedDevice, type SharedDeviceId } from '../data/sharedSync';

interface SharedSyncConnectProps {
  deviceId: SharedDeviceId;
  isOnline: boolean;
  onConnected: () => void;
}

export function SharedSyncConnect({ deviceId, isOnline, onConnected }: SharedSyncConnectProps) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!isOnline) return null;

  const connect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || password.length < 8) return;
    setBusy(true);
    setError('');
    try {
      await loginSharedDevice(deviceId, password);
      setPassword('');
      setOpen(false);
      onConnected();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'اتصال به همگام‌سازی انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 left-4 z-[110] inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-slate-950/90 px-4 py-2.5 text-xs font-semibold text-cyan-100 shadow-xl backdrop-blur-xl"
      >
        <Cloud size={15} />
        اتصال به همگام‌سازی
      </button>
      {open && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form onSubmit={connect} className="w-full max-w-sm rounded-2xl border border-white/10 bg-slate-950 p-5 text-white shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">اتصال فضای مشترک</h2>
                <p className="mt-1 text-xs text-slate-400">برای ارسال تغییرات آفلاین، رمز مشترک را وارد کن.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="بستن" className="rounded-lg p-2 text-slate-400 hover:bg-white/10">
                <X size={18} />
              </button>
            </div>
            <label htmlFor="shared-sync-password" className="mb-2 block text-xs text-slate-300">رمز عبور مشترک</label>
            <div className="relative">
              <LockKeyhole size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                id="shared-sync-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
                className="h-11 w-full rounded-xl border border-white/10 bg-slate-900 px-10 text-sm outline-none focus:border-cyan-300/50"
                placeholder="حداقل ۸ نویسه"
              />
            </div>
            {error && <p role="alert" className="mt-3 rounded-lg bg-rose-400/10 p-2 text-xs text-rose-200">{error}</p>}
            <button type="submit" disabled={busy || password.length < 8} className="mt-4 h-11 w-full rounded-xl bg-cyan-300 text-sm font-bold text-slate-950 disabled:opacity-50">
              {busy ? 'در حال اتصال…' : 'اتصال و همگام‌سازی'}
            </button>
          </form>
        </div>
      )}
    </>
  );
}
