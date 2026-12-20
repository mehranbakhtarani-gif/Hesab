import React, { useEffect, useState } from 'react';
import { AutoSnapshotsPanel } from './UtilityModals';
import {
  CURRENCY_META,
  RBAC_PERMISSION_LABELS,
  RBAC_ROLE_PRESETS,
  toPersianDigits,
  USER_ROLE_LABELS,
} from '../data/accountingData';
import { hashOperatorPin } from '../data/accountingCore';
import { acceptPeerAnswer, acceptPeerOffer, createPeerOffer } from '../data/webrtcPeerTransport';
import { playAudioCue, UI_ACCENT_PRESETS } from '../data/enterpriseEngines';
import {
  acceptPairingResponderOffer,
  broadcastMeshPacket,
  createPairingInvitationChallenge,
  ensureLocalMeshIdentity,
  loadPairedPeersFromIdb,
  LocalMeshIdentitySummary,
  respondToPairingChallenge,
  revokePairedPeerInIdb,
  rotateLocalMeshIdentity,
  savePairedPeerToIdb,
  listDurablePeerConflicts,
  resolveDurablePeerConflict,
  type DurablePeerConflict,
} from '../data/indexedDbVault';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackupEnvelope,
} from '../data/parityEngines';
import { STORAGE_KEYS, type FullBackupSnapshot } from '../data/storage';
import { chooseWorkspaceFolder, disconnectWorkspaceFolder, getWorkspaceFolderStatus, WorkspaceFolderStatus, watchWorkspaceFolder, writeWorkspaceFolderSnapshot } from '../data/workspaceFolder';
import {
  getSavedSharedDevice,
  getSavedSharedSession,
  loginSharedDevice,
  logoutSharedDevice,
  SHARED_DEVICE_OPTIONS,
  uploadEncryptedBackupToSupabase,
  downloadEncryptedBackupFromSupabase,
  type SharedDeviceId,
} from '../data/sharedSync';
import {
  CompanySettings,
  ConflictPolicy,
  CustomThemeColors,
  ForeignCurrencyCode,
  InvoiceAccentColor,
  InvoiceFontFamily,
  InvoicePaperSize,
  InvoicePrintSettings,
  InvoiceTemplateStyle,
  InvoiceUnitMode,
  LocalSnapshotRecord,
  PairedPeerRecord,
  RbacOperatorRecord,
  RbacPermissions,
  RenderQualityMode,
  RenderRateMode,
  ThemeMode,
  TopBarPreferences,
  UserPreferences,
  UserRole,
} from '../types';

export type SettingsTabKey = 'profile' | 'company' | 'invoice' | 'backup' | 'p2p';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTabKey;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  role: UserRole;
  onChangeRole: (role: UserRole) => void;
  operators: RbacOperatorRecord[];
  onAddOperator: (op: RbacOperatorRecord) => void;
  onSwitchOperator: (op: RbacOperatorRecord) => void;
  onToggleOperatorActive: (id: string) => void;
  onUpdateOperatorPin?: (id: string, pinHash: string) => void;
  userPrefs: UserPreferences;
  onUpdateUserPrefs: (next: UserPreferences) => void;
  company: CompanySettings;
  onUpdateCompany: (next: CompanySettings) => void;
  invoiceSettings: InvoicePrintSettings;
  onUpdateInvoiceSettings: (next: InvoicePrintSettings) => void;
  snapshots: LocalSnapshotRecord[];
  onCreateSnapshot: (label: string) => Promise<boolean>;
  onGetBackupSnapshot: () => Promise<FullBackupSnapshot>;
  onRestoreSnapshot: (snap: LocalSnapshotRecord) => Promise<boolean>;
  onDeleteSnapshot: (id: string) => void;
  onImportBackup: (jsonText: string) => Promise<boolean | 'partial'>;
  onSelectiveReset: (scope: 'invoices' | 'journals' | 'settings') => void;
  onResetDemo: () => void;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
  compactHeaderNav?: boolean;
  onToggleCompactHeaderNav?: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
  onPeerPaired?: (peerDeviceId: string) => Promise<void>;
  onResolvePeerConflict?: (conflict: DurablePeerConflict, choice: 'local' | 'remote') => Promise<void>;
}

const TEMPLATE_OPTIONS: { id: InvoiceTemplateStyle; title: string }[] = [
  { id: 'modern_textile', title: 'مدرن بازرگانی' },
  { id: 'official_tax', title: 'رسمی سامانه مودیان' },
  { id: 'holoo_classic', title: 'کلاسیک شرکتی' },
  { id: 'compact_a5', title: 'نیم‌برگ سریع (A5)' },
];

const ACCENT_COLORS: { id: InvoiceAccentColor; label: string; swatch: string }[] = [
  { id: 'rose', label: 'زرشکی بیلیون', swatch: 'bg-[#B50C08]' },
  { id: 'teal', label: 'فیروزه‌ای', swatch: 'bg-teal-700' },
  { id: 'navy', label: 'سرمه‌ای رسمی', swatch: 'bg-blue-900' },
  { id: 'emerald', label: 'زمردی', swatch: 'bg-emerald-700' },
  { id: 'slate', label: 'ذغالی مودیان', swatch: 'bg-slate-800' },
];

const FONT_OPTIONS: { id: InvoiceFontFamily; label: string }[] = [
  { id: 'vazirmatn', label: 'وزیرمتن (استاندارد)' },
  { id: 'iransans', label: 'ایران‌سنس' },
  { id: 'shabnam', label: 'شبنم' },
  { id: 'tahoma', label: 'تاهوما اداری' },
  { id: 'naskh', label: 'بی‌نازنین / رسمی' },
];

const SECTION_LABELS: Record<'header' | 'parties' | 'items' | 'totals' | 'footer', string> = {
  header: 'سربرگ و لوگو',
  parties: 'مشخصات طرفین',
  items: 'جدول اقلام کالا',
  totals: 'جمع کل و مالیات',
  footer: 'QR مودیان و امضا',
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'profile',
  themeMode,
  onChangeThemeMode,
  role,
  onChangeRole,
  operators,
  onAddOperator,
  onSwitchOperator,
  onToggleOperatorActive,
  onUpdateOperatorPin,
  userPrefs,
  onUpdateUserPrefs,
  company,
  onUpdateCompany,
  invoiceSettings,
  onUpdateInvoiceSettings,
  snapshots,
  onCreateSnapshot,
  onGetBackupSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onImportBackup,
  onSelectiveReset,
  onResetDemo,
  canInstallPwa = false,
  onInstallPwa,
  compactHeaderNav = false,
  onToggleCompactHeaderNav,
  onClose,
  onNotify,
  onPeerPaired,
  onResolvePeerConflict,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);
  useEffect(() => {
    if (role === 'supervisor' && activeTab !== 'backup' && activeTab !== 'p2p') setActiveTab('backup');
  }, [role, activeTab]);
  const [settingsSearch, setSettingsSearch] = useState('');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [newOpName, setNewOpName] = useState('');
  const [newOpEmail, setNewOpEmail] = useState('');
  const [newOpRole, setNewOpRole] = useState<UserRole>('auditor');
  const [pinEditOpId, setPinEditOpId] = useState<string | null>(null);
  const [opPinDraft, setOpPinDraft] = useState('');
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [pendingEncryptedRaw, setPendingEncryptedRaw] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState('');
  const [cloudDeviceId, setCloudDeviceId] = useState<SharedDeviceId>(() => getSavedSharedDevice() ?? SHARED_DEVICE_OPTIONS[0].id);
  const [cloudAccessPassword, setCloudAccessPassword] = useState('');
  const [cloudSession, setCloudSession] = useState(() => getSavedSharedSession());
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudNotice, setCloudNotice] = useState('');
  const [workspaceFolderStatus, setWorkspaceFolderStatus] = useState<WorkspaceFolderStatus>({ supported: false, connected: false, permission: 'unknown' });
  const [externalFolderSnapshot, setExternalFolderSnapshot] = useState<string | null>(null);
  const [folderBusy, setFolderBusy] = useState(false);
  const [restoreScope, setRestoreScope] = useState({
    journals: true,
    invoices: true,
    inventory: true,
    cheques: true,
    parties: true,
    settings: true,
  });

  // Reciprocal 3-Device P2P Pairing state
  const [meshIdentity, setMeshIdentity] = useState<LocalMeshIdentitySummary | null>(null);
  const [pairedPeers, setPairedPeers] = useState<PairedPeerRecord[]>([]);
  const [generatedChallengeJson, setGeneratedChallengeJson] = useState('');
  const [generatedOfferJson, setGeneratedOfferJson] = useState('');
  const [incomingHandshakeJson, setIncomingHandshakeJson] = useState('');
  const [meshPairingMsg, setMeshPairingMsg] = useState('');
  const [peerSignalInput, setPeerSignalInput] = useState('');
  const [peerSignalOutput, setPeerSignalOutput] = useState('');
  const [peerTransportStatus, setPeerTransportStatus] = useState('');
  const [peerConflicts, setPeerConflicts] = useState<DurablePeerConflict[]>([]);
  const [peerConflictBusyId, setPeerConflictBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!open || activeTab !== 'p2p') return;
    let active = true;
    const refresh = async () => {
      try {
        const rows = await listDurablePeerConflicts();
        if (active) setPeerConflicts(rows);
      } catch {
        if (active) setPeerConflicts([]);
      }
    };
    void refresh();
    return () => { active = false; };
  }, [open, activeTab]);

  useEffect(() => {
    if (!open || activeTab !== 'backup') return;
    setCloudSession(getSavedSharedSession());
    let cancelled = false;
    void getWorkspaceFolderStatus().then((status) => { if (!cancelled) setWorkspaceFolderStatus(status); }).catch((error) => {
      if (!cancelled) setBackupNotice(error instanceof Error ? error.message : 'خواندن وضعیت پوشه ناموفق بود.');
    });
    const stopWatching = watchWorkspaceFolder((raw) => {
      setExternalFolderSnapshot(raw);
      setBackupNotice('تغییر بیرونی در فایل فضای کاری این دستگاه شناسایی شد؛ واردسازی فقط با تأیید شما انجام می‌شود.');
    }, (error) => setBackupNotice(error.message));
    return () => { cancelled = true; stopWatching(); };
  }, [open, activeTab]);
  useEffect(() => {
    if (!open || activeTab !== 'p2p') return;
    let cancelled = false;
    void (async () => {
      const [id, peers] = await Promise.all([
        ensureLocalMeshIdentity(),
        loadPairedPeersFromIdb(),
      ]);
      if (!cancelled) {
        setMeshIdentity(id);
        setPairedPeers(peers);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, activeTab]);

  if (!open) return null;

  const customColors: CustomThemeColors = userPrefs.customThemeColors ?? {
    primaryHex: '#B50C08',
    accentHex: '#0369A1',
    warningHex: '#EA580C',
    dangerHex: '#BA1A1A',
  };

  const topBarPrefs: TopBarPreferences = userPrefs.topBarPrefs ?? {
    showClock: true,
    showAudioToggle: true,
    showCurrencyToggle: true,
    showQuickSearch: true,
  };

  const SEARCH_HINTS: { kw: string; label: string; tab: SettingsTabKey }[] = [
    { kw: 'pin رمز قفل امنیتی گاوصندوق', label: 'رمز PIN، گاوصندوق آفلاین و قفل خودکار', tab: 'profile' },
    { kw: 'تم اورا رنگ صوتی rbac اپراتور ساعت نوار', label: 'پوسته، ۴ رنگ سفارشی، نوار بالا و RBAC', tab: 'profile' },
    { kw: 'شرکت مالی مودیان شبا شناسه', label: 'اطلاعات شرکت و مودیان', tab: 'company' },
    { kw: 'لوگو فونت فاکتور چاپ واحد', label: 'طراحی فاکتور و فونت چاپ', tab: 'invoice' },
    { kw: 'اسنپ شات بکاپ json رمزگذاری پوشه بازنشانی', label: 'اسنپ‌شات، بکاپ رمزگذاری‌شده و پوشه محلی', tab: 'backup' },
    { kw: 'p2p مش همگام سازی آفلاین کیفیت رندر pwa اعلان', label: 'شبکه P2P، نرخ رندر، اسکرول مجازی و نصب PWA', tab: 'p2p' },
  ];
  const matchedHints = settingsSearch.trim()
    ? SEARCH_HINTS.filter(
        (h) => h.kw.includes(settingsSearch.trim().toLowerCase()) || h.label.includes(settingsSearch.trim())
      )
    : [];
  const visibleHints = role === 'supervisor' ? matchedHints.filter((hint) => hint.tab === 'backup') : matchedHints;

  const sectionOrder = invoiceSettings.sectionOrder ?? ['header', 'parties', 'items', 'totals', 'footer'];

  const handleDownloadJsonBackup = async () => {
    try {
      const snap = await onGetBackupSnapshot();
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billion-hesab-backup-${company.fiscalYear}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify('فایل پشتیبان کامل JSON با موفقیت دانلود شد.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ساخت فایل پشتیبان JSON ناموفق بود.';
      setBackupNotice(message);
      onNotify(message);
    }
  };

  const handleDownloadEncryptedBackup = async () => {
    try {
      const snap = await onGetBackupSnapshot();
      const envelope = await encryptBackupPayload(JSON.stringify(snap), backupPassphrase);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `billion-hesab-${company.fiscalYear}.bhesab.enc.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupNotice(`فایل پشتیبان رمزگذاری‌شده با الگوریتم ${envelope.alg} دانلود شد.`);
      onNotify('فایل پشتیبان رمزگذاری‌شده AES-256 آماده و دانلود شد.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در رمزگذاری پشتیبان.';
      setBackupNotice(msg);
      onNotify(msg);
    }
  };

  const handleConnectCloudBackup = async () => {
    if (cloudAccessPassword.trim().length < 8) {
      setCloudNotice('رمز اتصال پشتیبان ابری باید حداقل ۸ نویسه باشد.');
      return;
    }
    setCloudBusy(true);
    try {
      const session = await loginSharedDevice(cloudDeviceId, cloudAccessPassword);
      setCloudSession(session);
      setCloudAccessPassword('');
      // The third backup slot is always the restricted Supervisor; the two
      // manager slots receive the manager role on this device.
      onChangeRole(cloudDeviceId === 'shop_laptop' ? 'supervisor' : 'chief_accountant');
      setCloudNotice(cloudDeviceId === 'shop_laptop'
        ? 'اتصال پشتیبان برقرار شد؛ نقش این دستگاه به ناظر فقط‌پشتیبان محدود شد.'
        : 'اتصال پشتیبان برقرار شد؛ نقش این دستگاه مدیر شد. همگام‌سازی زنده همچنان فقط P2P است.');
    } catch (error) {
      setCloudNotice(error instanceof Error ? error.message : 'اتصال پشتیبان ابری ناموفق بود.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleDisconnectCloudBackup = async () => {
    setCloudBusy(true);
    try {
      await logoutSharedDevice(cloudSession);
      setCloudSession(null);
      setCloudNotice('نشست پشتیبان ابری این دستگاه بسته شد.');
    } catch (error) {
      setCloudNotice(error instanceof Error ? error.message : 'قطع نشست پشتیبان ابری ناموفق بود.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleUploadCloudBackup = async () => {
    if (!cloudSession) { setCloudNotice('ابتدا اتصال امن پشتیبان را برقرار کنید.'); return; }
    if (backupPassphrase.trim().length < 8) { setCloudNotice('رمز پشتیبان ابری باید حداقل ۸ نویسه باشد.'); return; }
    setCloudBusy(true);
    try {
      const snapshot = await onGetBackupSnapshot();
      const envelope = await encryptBackupPayload(JSON.stringify(snapshot), backupPassphrase);
      if (envelope.alg !== 'AES-GCM-PBKDF2') {
        throw new Error('رمزگذاری AES-GCM در این مرورگر در دسترس نیست؛ بارگذاری ابری متوقف شد.');
      }
      const result = await uploadEncryptedBackupToSupabase(envelope);
      setCloudNotice(`پشتیبان رمزگذاری‌شده روی فضای خصوصی ذخیره شد · ${toPersianDigits(Math.round(result.sizeBytes / 1024))} کیلوبایت`);
      onNotify('پشتیبان رمزگذاری‌شده در فضای ابری ذخیره شد.');
    } catch (error) {
      setCloudNotice(error instanceof Error ? error.message : 'بارگذاری پشتیبان ابری ناموفق بود.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleRestoreCloudBackup = async () => {
    if (!cloudSession) { setCloudNotice('ابتدا اتصال امن پشتیبان را برقرار کنید.'); return; }
    if (backupPassphrase.trim().length < 8) { setCloudNotice('برای رمزگشایی، رمز پشتیبان حداقل ۸ نویسه را وارد کنید.'); return; }
    if (!window.confirm('بازیابی پشتیبان ابری، داده‌های فعلی این دستگاه را با نسخهٔ ذخیره‌شده جایگزین می‌کند. رکوردهایی که حذف آن‌ها قبلاً بین دستگاه‌ها ثبت شده، برای جلوگیری از بازگشت ناخواسته همچنان حذف‌شده می‌مانند. ابتدا یک اسنپ‌شات محلی ساخته می‌شود. ادامه می‌دهید؟')) return;
    setCloudBusy(true);
    try {
      const snapshotSaved = await onCreateSnapshot('قبل از بازیابی پشتیبان ابری');
      if (!snapshotSaved) throw new Error('اسنپ‌شات محافظتی ذخیره نشد؛ بازیابی ابری متوقف شد و داده‌های فعلی دست‌نخورده ماندند.');
      const envelope = await downloadEncryptedBackupFromSupabase();
      if (!isEncryptedBackupEnvelope(envelope) || envelope.alg !== 'AES-GCM-PBKDF2') {
        throw new Error('نسخهٔ ابری یک envelope معتبر AES-GCM نیست.');
      }
      const plain = await decryptBackupPayload(envelope, backupPassphrase);
      const restored = await onImportBackup(plain);
      if (restored === true) {
        setCloudNotice('پشتیبان ابری رمزگشایی و بازیابی شد.');
        onNotify('بازیابی پشتیبان ابری کامل شد.');
      } else if (restored === 'partial') {
        setCloudNotice('بازیابی اصلی ثبت شد؛ بخشی از بازسازی نمای مرورگر نیاز به بررسی دارد.');
      } else {
        setCloudNotice('بازیابی انجام نشد؛ داده‌های قبلی حفظ شدند.');
      }
    } catch (error) {
      setCloudNotice(error instanceof Error ? error.message : 'بازیابی پشتیبان ابری ناموفق بود.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSaveToLocalFolder = async () => {
    setFolderBusy(true);
    try {
      const status = await chooseWorkspaceFolder();
      await writeWorkspaceFolderSnapshot(await onGetBackupSnapshot());
      setWorkspaceFolderStatus({ ...status, lastWriteAt: new Date().toISOString() });
      setExternalFolderSnapshot(null);
      setBackupNotice('پوشهٔ «' + status.folderName + '» متصل شد و نسخهٔ اولیه ذخیره شد. از این پس تغییرات برنامه در فایل hesab-workspace.json این پوشه نیز ثبت می‌شوند.');
      onNotify('پوشهٔ کاری این دستگاه متصل شد.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'اتصال پوشهٔ کاری ناموفق بود.';
      setBackupNotice(message); onNotify(message);
    } finally { setFolderBusy(false); }
  };

  const handleSyncWorkspaceFolderNow = async () => {
    setFolderBusy(true);
    try {
      await writeWorkspaceFolderSnapshot(await onGetBackupSnapshot());
      setWorkspaceFolderStatus(await getWorkspaceFolderStatus());
      setBackupNotice('نسخهٔ فعلی فضای کاری در پوشهٔ این دستگاه ذخیره شد.');
    } catch (error) { setBackupNotice(error instanceof Error ? error.message : 'ذخیره در پوشه ناموفق بود.'); }
    finally { setFolderBusy(false); }
  };

  const handleImportExternalFolderSnapshot = async () => {
    if (!externalFolderSnapshot) return;
    if (!window.confirm('این فایل یک نسخهٔ کامل از فضای کاری است و بازیابی آن ممکن است داده‌های فعلی این دستگاه را جایگزین کند. ادامه می‌دهید؟')) return;
    setFolderBusy(true);
    try {
      const result = await onImportBackup(externalFolderSnapshot);
      if (result) {
        setExternalFolderSnapshot(null);
        await writeWorkspaceFolderSnapshot(await onGetBackupSnapshot());
        setBackupNotice('نسخهٔ پوشه بازیابی شد و فایل با وضعیت فعلی برنامه به‌روزرسانی شد.');
      } else setBackupNotice('بازیابی انجام نشد؛ داده‌های فعلی حفظ شدند.');
    } catch (error) { setBackupNotice(error instanceof Error ? error.message : 'بازیابی نسخهٔ پوشه ناموفق بود.'); }
    finally { setFolderBusy(false); }
  };

  const handlePhotoUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'avatar' | 'logo'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'avatar') {
          onUpdateUserPrefs({ ...userPrefs, profilePhotoDataUrl: reader.result });
          onNotify('تصویر پروفایل اپراتور ذخیره شد.');
        } else {
          onUpdateInvoiceSettings({ ...invoiceSettings, logoDataUrl: reader.result });
          onNotify('لوگوی اختصاصی فاکتور ذخیره شد.');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const moveInvoiceCol = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= invoiceSettings.columnOrder.length) return;
    const next = [...invoiceSettings.columnOrder];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onUpdateInvoiceSettings({ ...invoiceSettings, columnOrder: next });
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sectionOrder.length) return;
    const next = [...sectionOrder];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onUpdateInvoiceSettings({ ...invoiceSettings, sectionOrder: next });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="تنظیمات کاربری، شرکت و فاکتور"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-4 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
          <div>
            <h2 className="font-title text-[16px] font-bold">
              تنظیمات جامع بیلیون حساب (ظاهر، اپراتورهای RBAC، فاکتور، اسنپ‌شات و پشتیبان)
            </h2>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              تمام تنظیمات بلافاصله ذخیره و در فضای Glass-Bento اعمال می‌شوند
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن تنظیمات"
            className="w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Smart Settings Keyword Search */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
            <span className="material-symbols-outlined text-[16px] text-light-primary">manage_search</span>
            <input
              type="text"
              value={settingsSearch}
              onChange={(e) => setSettingsSearch(e.target.value)}
              placeholder="جستجوی هوشمند تنظیمات (مثلاً: PIN، فونت، لوگو، P2P، کیفیت رندر، بکاپ)..."
              className="flex-1 bg-transparent outline-none text-[12px]"
            />
            {settingsSearch && (
              <button type="button" onClick={() => setSettingsSearch('')} className="text-[11px] cursor-pointer">
                پاک‌کردن
              </button>
            )}
          </div>
          {visibleHints.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {visibleHints.map((h) => (
                <button
                  key={h.label}
                  type="button"
                  onClick={() => {
                    setActiveTab(h.tab);
                    setSettingsSearch('');
                  }}
                  className="px-2.5 py-1 rounded-full bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                >
                  پرش به: {h.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Settings Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto md:flex-wrap border-b border-light-outline-variant dark:border-dark-outline-variant pb-2 no-scrollbar">
          {[
            { id: 'profile' as const, label: 'کاربر، تم/اورا، صدا و RBAC', icon: 'person' },
            { id: 'company' as const, label: 'مشخصات شرکت و مودیان', icon: 'business' },
            { id: 'invoice' as const, label: 'طراحی فاکتور و چاپ', icon: 'receipt_long' },
            { id: 'backup' as const, label: 'اسنپ‌شات محلی و پشتیبان', icon: 'backup' },
            { id: 'p2p' as const, label: 'همگام‌سازی P2P، آفلاین و سیستم', icon: 'hub' },
          ].filter((tab) => role !== 'supervisor' || tab.id === 'backup' || tab.id === 'p2p').map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-light-primary dark:bg-dark-primary-container text-white'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: Profile, Theme/Aura, Accent Swatches, Audio Cues & Multi-Operator RBAC */}
        {activeTab === 'profile' && (
          <div className="flex flex-col gap-4 text-[12px]">
            {/* Profile Photo + Info */}
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant">
              {userPrefs.profilePhotoDataUrl ? (
                <img
                  src={userPrefs.profilePhotoDataUrl}
                  alt={userPrefs.displayName}
                  className="w-12 h-12 rounded-full object-cover border border-light-primary"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-light-primary text-white flex items-center justify-center font-bold text-[16px]">
                  {userPrefs.displayName.slice(0, 1)}
                </div>
              )}
              <div className="w-full sm:w-auto sm:flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={userPrefs.displayName}
                  onChange={(e) => onUpdateUserPrefs({ ...userPrefs, displayName: e.target.value })}
                  placeholder="نام اپراتور..."
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                />
                <input
                  type="email"
                  dir="ltr"
                  value={userPrefs.email}
                  onChange={(e) => onUpdateUserPrefs({ ...userPrefs, email: e.target.value })}
                  placeholder="ایمیل..."
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                />
                <div className="flex items-center gap-1.5">
                  <label className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer">
                    آپلود عکس پروفایل
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handlePhotoUpload(e, 'avatar')}
                    />
                  </label>
                  {userPrefs.profilePhotoDataUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdateUserPrefs({ ...userPrefs, profilePhotoDataUrl: '' })}
                      className="px-2 py-1.5 rounded-lg bg-light-error-container text-light-on-error-container text-[11px] cursor-pointer"
                    >
                      حذف
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Theme Mode, Accent Color, Audio Feedback */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">پوسته سه حالته نمایش</span>
                <select
                  value={themeMode}
                  onChange={(e) => onChangeThemeMode(e.target.value as ThemeMode)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="light">حالت روز (انبار روشن)</option>
                  <option value="dark">حالت شب (انبار شب)</option>
                  <option value="aura">حالت اورا (شب + افکت شفق)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">واحد نمایش پول</span>
                <select
                  value={userPrefs.currencyUnit}
                  onChange={(e) =>
                    onUpdateUserPrefs({ ...userPrefs, currencyUnit: e.target.value as 'IRR' | 'IRT' })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="IRR">ریال ایران (IRR)</option>
                  <option value="IRT">تومان (IRT)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">تراکم جداول</span>
                <select
                  value={userPrefs.tableDensity}
                  onChange={(e) =>
                    onUpdateUserPrefs({
                      ...userPrefs,
                      tableDensity: e.target.value as 'comfortable' | 'compact',
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="comfortable">راحت (استاندارد)</option>
                  <option value="compact">فشرده (تراکم بالا)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">قفل خودکار جلسه</span>
                <select
                  value={userPrefs.idleLockMinutes}
                  onChange={(e) =>
                    onUpdateUserPrefs({
                      ...userPrefs,
                      idleLockMinutes: Number(e.target.value) as 0 | 1 | 5 | 15,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value={0}>خاموش</option>
                  <option value={1}>۱ دقیقه بی‌فعالیتی</option>
                  <option value={5}>۵ دقیقه بی‌فعالیتی</option>
                  <option value={15}>۱۵ دقیقه بی‌فعالیتی</option>
                </select>
              </label>
            </div>

            {/* UI Accent Presets, 4-Color Customizer, TopBar Preferences & Sound Feedback */}
            <div className="p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">رنگ تاکیدی رابط کاربری (Accent Theme):</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {UI_ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onUpdateUserPrefs({
                          ...userPrefs,
                          uiAccentPreset: preset.id,
                          customThemeColors: {
                            ...customColors,
                            primaryHex: preset.primaryHex,
                          },
                        });
                        onNotify(`رنگ تاکیدی به «${preset.label}» تغییر یافت.`);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] cursor-pointer ${
                        (userPrefs.uiAccentPreset ?? 'billion-crimson') === preset.id
                          ? 'border-light-primary font-bold bg-white dark:bg-dark-surface-container-low'
                          : 'border-transparent'
                      }`}
                    >
                      <span className={`w-3 h-3 rounded-full ${preset.swatchClass}`} />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 4-Color Granular UI Theme Customizer */}
              <div className="pt-2 border-t border-light-outline-variant space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">شخصی‌ساز ۴ رنگ زنده رابط کاربری (Live Theme Palette):</span>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateUserPrefs({
                        ...userPrefs,
                        uiAccentPreset: 'billion-crimson',
                        customThemeColors: {
                          primaryHex: '#B50C08',
                          accentHex: '#0369A1',
                          warningHex: '#EA580C',
                          dangerHex: '#BA1A1A',
                        },
                      });
                      onNotify('رنگ‌های استاندارد بیلیون حساب بازنشانی شد.');
                    }}
                    className="px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container-high text-[10.5px] font-semibold cursor-pointer"
                  >
                    بازنشانی ۴ رنگ پیش‌فرض
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {(
                    [
                      { key: 'primaryHex', label: 'رنگ اصلی (Primary)' },
                      { key: 'accentHex', label: 'رنگ تاکیدی (Accent)' },
                      { key: 'warningHex', label: 'هشدار (Warning)' },
                      { key: 'dangerHex', label: 'خطر / بحرانی (Danger)' },
                    ] as const
                  ).map((c) => (
                    <label
                      key={c.key}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white/80 dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer min-w-0"
                    >
                      <span className="text-[11px] font-semibold truncate">{c.label}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[10px] text-light-on-surface-variant" dir="ltr">
                          {customColors[c.key]}
                        </span>
                        <input
                          type="color"
                          aria-label={c.label}
                          value={customColors[c.key]}
                          onChange={(e) =>
                            onUpdateUserPrefs({
                              ...userPrefs,
                              customThemeColors: { ...customColors, [c.key]: e.target.value },
                            })
                          }
                          className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer p-0"
                        />
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* TopBar Item Visibility & Compact Nav */}
              <div className="pt-2 border-t border-light-outline-variant space-y-1.5">
                <div className="font-bold">شخصی‌سازی اقلام نوار بالای صفحه (TopBar Controls):</div>
                <div className="flex flex-wrap gap-3 text-[11.5px]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={topBarPrefs.showClock}
                      onChange={(e) =>
                        onUpdateUserPrefs({
                          ...userPrefs,
                          topBarPrefs: { ...topBarPrefs, showClock: e.target.checked },
                        })
                      }
                    />
                    <span>ساعت دیجیتال فارسی</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={topBarPrefs.showAudioToggle}
                      onChange={(e) =>
                        onUpdateUserPrefs({
                          ...userPrefs,
                          topBarPrefs: { ...topBarPrefs, showAudioToggle: e.target.checked },
                        })
                      }
                    />
                    <span>دکمه سریع صدا</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={topBarPrefs.showCurrencyToggle}
                      onChange={(e) =>
                        onUpdateUserPrefs({
                          ...userPrefs,
                          topBarPrefs: { ...topBarPrefs, showCurrencyToggle: e.target.checked },
                        })
                      }
                    />
                    <span>تغییر واحد ریال/تومان</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={topBarPrefs.showQuickSearch}
                      onChange={(e) =>
                        onUpdateUserPrefs({
                          ...userPrefs,
                          topBarPrefs: { ...topBarPrefs, showQuickSearch: e.target.checked },
                        })
                      }
                    />
                    <span>دکمه جستجوی سریع</span>
                  </label>
                  {onToggleCompactHeaderNav && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-light-tertiary">
                      <input
                        type="checkbox"
                        checked={compactHeaderNav}
                        onChange={onToggleCompactHeaderNav}
                      />
                      <span>نوار ناوبری فشرده</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(userPrefs.audioFeedbackEnabled)}
                    onChange={(e) =>
                      onUpdateUserPrefs({ ...userPrefs, audioFeedbackEnabled: e.target.checked })
                    }
                  />
                  <span className="font-semibold">بازخورد صوتی هوشمند (Web Audio Feedback) هنگام ثبت سند</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => playAudioCue('success', true)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                  >
                    تست صدای تایید
                  </button>
                  <button
                    type="button"
                    onClick={() => playAudioCue('warning', true)}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer"
                  >
                    تست صدای هشدار
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant cursor-pointer">
                <div>
                  <div className="font-bold">حالت محرمانگی مبالغ (Privacy Blur)</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    تار کردن مبالغ حساس تا حرکت ماوس روی رقم
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={userPrefs.privacyBlur}
                  onChange={(e) => onUpdateUserPrefs({ ...userPrefs, privacyBlur: e.target.checked })}
                />
              </label>

              <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant">
                <span className="font-bold">تغییر / تنظیم رمز PIN قفل جلسه</span>
                <div className="flex flex-wrap gap-1.5">
                  {userPrefs.sessionPin && (
                    <input
                      type="password"
                      dir="ltr"
                      value={currentPinInput}
                      onChange={(e) => setCurrentPinInput(e.target.value)}
                      placeholder="PIN فعلی"
                      className="w-24 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                    />
                  )}
                  <input
                    type="password"
                    dir="ltr"
                    value={newPinInput}
                    onChange={(e) => setNewPinInput(e.target.value)}
                    placeholder="PIN جدید (خالی=حذف)"
                    className="flex-1 min-w-[120px] px-2.5 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (userPrefs.sessionPin && currentPinInput !== userPrefs.sessionPin) {
                        setPinMsg('رمز PIN فعلی اشتباه است.');
                        return;
                      }
                      onUpdateUserPrefs({ ...userPrefs, sessionPin: newPinInput.trim() });
                      setCurrentPinInput('');
                      setNewPinInput('');
                      setPinMsg(newPinInput.trim() ? 'رمز PIN جدید ذخیره شد.' : 'رمز PIN حذف شد.');
                    }}
                    className="px-3 py-1 rounded bg-light-primary text-white font-semibold cursor-pointer"
                  >
                    اعمال PIN
                  </button>
                </div>
                {pinMsg && <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">{pinMsg}</div>}
              </div>
            </div>

            {/* Offline Vault Security */}
            <div className="p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(userPrefs.offlineVaultProtected)}
                  onChange={(e) =>
                    onUpdateUserPrefs({ ...userPrefs, offlineVaultProtected: e.target.checked })
                  }
                />
                <div>
                  <div className="font-bold">حفاظت گاوصندوق آفلاین (Offline Vault Encryption)</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    نشان‌گذاری داده‌های محلی و هشدار الزام رمزگذاری هنگام خروج بکاپ
                  </div>
                </div>
              </label>
              <input
                type="text"
                value={userPrefs.offlineVaultPasswordHint ?? ''}
                onChange={(e) =>
                  onUpdateUserPrefs({ ...userPrefs, offlineVaultPasswordHint: e.target.value })
                }
                placeholder="یادآور رمز گاوصندوق آفلاین..."
                className="w-full sm:w-60 px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11.5px]"
              />
            </div>

            {/* Multi-Operator RBAC Management */}
            <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant p-4 space-y-3.5 bg-light-surface-container-lowest/50 dark:bg-dark-surface-container-low/50">
              <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary">
                    admin_panel_settings
                  </span>
                  <div>
                    <div className="font-bold text-[13px]">مدیریت اپراتورها و سطح دسترسی پیشرفته (RBAC)</div>
                    <div className="text-[10.5px] text-light-on-surface-variant">کنترل دسترسی نقش‌محور، فعال‌سازی اپراتورها و تفکیک وظایف</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="انتخاب نقش پیش‌فرض سیستم"
                    value={role}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      onChangeRole(nextRole);
                      onUpdateUserPrefs({
                        ...userPrefs,
                        permissions: { ...RBAC_ROLE_PRESETS[nextRole] },
                      });
                      onNotify(`نقش پیش‌فرض سامانه به ${USER_ROLE_LABELS[nextRole]} تغییر یافت.`);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-bold text-[12px]"
                  >
                    {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((rk) => (
                      <option key={rk} value={rk}>{USER_ROLE_LABELS[rk]}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Operators Grid & Search */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] font-bold text-light-on-surface">فهرست اپراتورهای فعال ({operators.length})</span>
                  <input
                    type="text"
                    placeholder="جستجوی اپراتور..."
                    value={settingsSearch}
                    onChange={(e) => setSettingsSearch(e.target.value)}
                    className="px-2.5 py-1 rounded-xl bg-white dark:bg-dark-surface-container border border-light-outline-variant text-[11px] w-full sm:w-48"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {operators.map((op) => (
                    <div
                      key={op.id}
                      className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-col gap-2 shadow-sm"
                    >
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-1.5">
                          <span className="w-7 h-7 rounded-full bg-light-primary/15 text-light-primary dark:text-dark-primary font-bold text-[11px] flex items-center justify-center">
                            {op.fullName.charAt(0)}
                          </span>
                          <span className="font-bold text-[12px]">{op.fullName}</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${op.active ? 'bg-success-container text-on-success-container' : 'bg-light-error-container text-light-on-error-container'}`}>
                          {op.active ? 'فعال' : 'تعلیق شده'}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-light-on-surface-variant font-mono">{op.email}</div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-light-tertiary dark:text-dark-tertiary">
                        <span>نقش: {USER_ROLE_LABELS[op.role]}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                            op.pinHash
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface-variant'
                          }`}
                        >
                          {op.pinHash ? 'دارای رمز PIN' : 'بدون رمز'}
                        </span>
                      </div>
                      {onUpdateOperatorPin && pinEditOpId === op.id && (
                        <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                          <input
                            type="password"
                            inputMode="numeric"
                            dir="ltr"
                            maxLength={8}
                            value={opPinDraft}
                            onChange={(e) => setOpPinDraft(e.target.value)}
                            placeholder="PIN (۴ تا ۸ رقم)"
                            className="flex-1 min-w-[90px] px-2 py-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-mono"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const cleaned = opPinDraft.trim();
                              if (cleaned.length < 4) {
                                onNotify('رمز PIN اپراتور باید حداقل ۴ رقم باشد.');
                                return;
                              }
                              const hashed = await hashOperatorPin(cleaned);
                              onUpdateOperatorPin(op.id, hashed);
                              setOpPinDraft('');
                              setPinEditOpId(null);
                              onNotify(`رمز PIN اختصاصی برای ${op.fullName} با موفقیت ذخیره شد.`);
                            }}
                            className="px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[10.5px] font-bold cursor-pointer"
                          >
                            ذخیره
                          </button>
                          {op.pinHash && (
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateOperatorPin(op.id, '');
                                setOpPinDraft('');
                                setPinEditOpId(null);
                                onNotify(`رمز PIN اختصاصی ${op.fullName} حذف شد.`);
                              }}
                              className="px-2 py-1 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                            >
                              حذف
                            </button>
                          )}
                        </div>
                      )}
                      <div className="flex gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSwitchOperator(op);
                            onNotify(`ورود به عنوان اپراتور فعال: ${op.fullName}`);
                          }}
                          className="flex-1 py-1.5 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer shadow-sm hover:opacity-95 min-h-[32px]"
                        >
                          تغییر اپراتور
                        </button>
                        {onUpdateOperatorPin && (
                          <button
                            type="button"
                            onClick={() => {
                              setPinEditOpId((prev) => (prev === op.id ? null : op.id));
                              setOpPinDraft('');
                            }}
                            title="تنظیم یا تغییر رمز PIN اختصاصی"
                            className="px-2.5 py-1.5 rounded-lg border border-light-outline-variant text-[11px] font-semibold cursor-pointer hover:bg-light-surface-container min-h-[32px]"
                          >
                            PIN
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleOperatorActive(op.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-light-outline-variant text-[11px] font-semibold cursor-pointer hover:bg-light-surface-container min-h-[32px]"
                        >
                          {op.active ? 'تعلیق' : 'فعال‌سازی'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Add New Operator Form */}
              <div className="p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant space-y-2">
                <div className="text-[11.5px] font-bold">ثبت اپراتور جدید در سامانه</div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newOpName}
                    onChange={(e) => setNewOpName(e.target.value)}
                    placeholder="نام کامل اپراتور..."
                    className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                  />
                  <input
                    type="email"
                    dir="ltr"
                    value={newOpEmail}
                    onChange={(e) => setNewOpEmail(e.target.value)}
                    placeholder="operator@company.ir"
                    className="flex-1 min-w-[170px] px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11.5px]"
                  />
                  <select
                    aria-label="انتخاب نقش اپراتور جدید"
                    value={newOpRole}
                    onChange={(e) => setNewOpRole(e.target.value as UserRole)}
                    className="px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                  >
                    {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((rk) => (
                      <option key={rk} value={rk}>{USER_ROLE_LABELS[rk]}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newOpName.trim()) {
                        onNotify('لطفاً نام اپراتور را وارد کنید.');
                        return;
                      }
                      onAddOperator({
                        id: `op-${Date.now()}`,
                        fullName: newOpName.trim(),
                        email: newOpEmail.trim() || 'operator@billionhesab.ir',
                        role: newOpRole,
                        active: true,
                        permissions: { ...RBAC_ROLE_PRESETS[newOpRole] },
                      });
                      setNewOpName('');
                      setNewOpEmail('');
                      onNotify('اپراتور جدید با موفقیت افزوده شد.');
                    }}
                    className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-[11.5px] cursor-pointer shadow hover:bg-emerald-700"
                  >
                    + افزودن اپراتور
                  </button>
                </div>
              </div>

              {/* Granular Permissions Editor with Quick Presets */}
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-bold">سطوح دسترسی تفکیک‌شده (دسترسی‌های جاری)</div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateUserPrefs({
                          ...userPrefs,
                          permissions: { ...RBAC_ROLE_PRESETS.chief_accountant },
                        });
                        onNotify('الگوی کامل حسابدار ارشد اعمال شد.');
                      }}
                      className="px-2 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[10.5px] font-bold cursor-pointer"
                    >
                      الگوی حسابدار ارشد
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateUserPrefs({
                          ...userPrefs,
                          permissions: { ...RBAC_ROLE_PRESETS.cfo },
                        });
                        onNotify('الگوی مدیر مالی اعمال شد.');
                      }}
                      className="px-2 py-1 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[10.5px] font-bold cursor-pointer"
                    >
                      الگوی مدیر مالی
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateUserPrefs({
                          ...userPrefs,
                          permissions: { ...RBAC_ROLE_PRESETS.warehouse },
                        });
                        onNotify('الگوی انباردار اعمال شد.');
                      }}
                      className="px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold cursor-pointer"
                    >
                      الگوی انباردار
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-xl bg-white dark:bg-dark-surface-container border border-light-outline-variant">
                  {(Object.keys(RBAC_PERMISSION_LABELS) as (keyof RbacPermissions)[]).map((permKey) => (
                    <label key={permKey} className="flex items-center gap-2.5 p-2 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container-low/60 cursor-pointer hover:bg-light-surface-container transition-colors">
                      <input
                        type="checkbox"
                        checked={userPrefs.permissions[permKey]}
                        onChange={(e) =>
                          onUpdateUserPrefs({
                            ...userPrefs,
                            permissions: { ...userPrefs.permissions, [permKey]: e.target.checked },
                          })
                        }
                        className="w-4 h-4 rounded text-light-primary focus:ring-light-primary"
                      />
                      <span className="text-[11.5px] font-medium">{RBAC_PERMISSION_LABELS[permKey]}</span>
                    </label>
                  ))}
                  <label className="sm:col-span-2 flex items-center gap-2.5 p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(userPrefs.showAllModules)}
                      onChange={(e) =>
                        onUpdateUserPrefs({
                          ...userPrefs,
                          showAllModules: e.target.checked,
                        })
                      }
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-[11.5px] font-semibold">
                      نمایش همه ۱۶ ماژول در نوار بالایی (لغو فیلتر نقش فعال)
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: Company & Legal Info */}
        {activeTab === 'company' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">نام حقوقی شرکت / فروشگاه</span>
              <input type="text" value={company.companyName} onChange={(e) => onUpdateCompany({ ...company, companyName: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">سال مالی جاری</span>
              <input type="text" value={company.fiscalYear} onChange={(e) => onUpdateCompany({ ...company, fiscalYear: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">شناسه ملی</span>
              <input type="text" dir="ltr" value={company.nationalId} onChange={(e) => onUpdateCompany({ ...company, nationalId: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کد اقتصادی</span>
              <input type="text" dir="ltr" value={company.economicCode} onChange={(e) => onUpdateCompany({ ...company, economicCode: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">شناسه یکتای حافظه مالیاتی (مودیان)</span>
              <input type="text" dir="ltr" value={company.moadianMemoryId} onChange={(e) => onUpdateCompany({ ...company, moadianMemoryId: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">تلفن فروشنده</span>
              <input type="text" dir="ltr" value={company.phone} onChange={(e) => onUpdateCompany({ ...company, phone: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold">نشانی قانونی فروشنده</span>
              <input type="text" value={company.address} onChange={(e) => onUpdateCompany({ ...company, address: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold">مشخصات حساب بانکی و شبا جهت درج در فاکتور</span>
              <input type="text" value={company.bankInfo} onChange={(e) => onUpdateCompany({ ...company, bankInfo: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
          </div>
        )}

        {/* TAB 3: Enhanced Invoice Designer (Fonts, Sizes, Section Ordering, Logo, Units, Columns) */}
        {activeTab === 'invoice' && (
          <div className="flex flex-col gap-4 text-[12px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">سبک قالب فاکتور</span>
                <select value={invoiceSettings.template} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, template: e.target.value as InvoiceTemplateStyle })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  {TEMPLATE_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">اندازه کاغذ پیش‌فرض</span>
                <select value={invoiceSettings.paperSize} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, paperSize: e.target.value as InvoicePaperSize })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <option value="A4">برگه کامل A4</option>
                  <option value="A5">نیم‌برگ A5</option>
                  <option value="thermal_80mm">فیش پرینتر ۸۰mm</option>
                  <option value="thermal_58mm">فیش پرینتر ۵۸mm</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">فونت چاپ فاکتور</span>
                <select value={invoiceSettings.fontFamily ?? 'vazirmatn'} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, fontFamily: e.target.value as InvoiceFontFamily })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">اندازه فونت</span>
                <select value={invoiceSettings.fontSizeScale ?? 'md'} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, fontSizeScale: e.target.value as 'sm' | 'md' | 'lg' })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <option value="sm">کوچک (فشرده)</option>
                  <option value="md">متوسط (استاندارد)</option>
                  <option value="lg">بزرگ (خوانا)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نمایش واحد کالا</span>
                <select value={invoiceSettings.unitDisplayMode} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, unitDisplayMode: e.target.value as InvoiceUnitMode })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <option value="1_unit">۱ واحدی (فقط وزن)</option>
                  <option value="2_units">۲ واحدی (وزن + کارتن)</option>
                  <option value="3_units">۳ واحدی (وزن + کارتن + بوبین)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ارز پیش‌فرض</span>
                <select value={invoiceSettings.defaultCurrency} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, defaultCurrency: e.target.value as ForeignCurrencyCode })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  {(Object.keys(CURRENCY_META) as ForeignCurrencyCode[]).map((c) => (
                    <option key={c} value={c}>{c} — {CURRENCY_META[c].label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">پیشوند شماره‌گذاری</span>
                <input type="text" dir="ltr" value={invoiceSettings.invoicePrefix} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, invoicePrefix: e.target.value })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شماره سریال بعدی</span>
                <input type="number" min={1} value={invoiceSettings.nextInvoiceSeq} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, nextInvoiceSeq: Number(e.target.value) || 1 })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">مالیات پیش‌فرض (٪)</span>
                <input type="number" min={0} max={30} value={invoiceSettings.defaultVatRate} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, defaultVatRate: Number(e.target.value) || 0 })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تخفیف پیش‌فرض (٪)</span>
                <input type="number" min={0} max={100} value={invoiceSettings.defaultDiscountPct} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, defaultDiscountPct: Number(e.target.value) || 0 })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">عنوان سربرگ فاکتور</span>
                <input type="text" value={invoiceSettings.customTitle} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, customTitle: e.target.value })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شرایط پرداخت پیش‌فرض</span>
                <input type="text" value={invoiceSettings.defaultPaymentTerms} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, defaultPaymentTerms: e.target.value })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">رنگ سربرگ:</span>
                {ACCENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onUpdateInvoiceSettings({ ...invoiceSettings, accentColor: c.id })}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] cursor-pointer ${
                      invoiceSettings.accentColor === c.id ? 'border-light-primary font-bold bg-white dark:bg-dark-surface-container-low' : 'border-transparent'
                    }`}
                  >
                    <span className={`w-3 h-3 rounded-full ${c.swatch}`} />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="px-3 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer">
                  {invoiceSettings.logoDataUrl ? 'تغییر لوگو' : 'آپلود لوگو'}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoUpload(e, 'logo')} />
                </label>
                {invoiceSettings.logoDataUrl && (
                  <button type="button" onClick={() => onUpdateInvoiceSettings({ ...invoiceSettings, logoDataUrl: '' })} className="px-2 py-1 rounded bg-light-error-container text-light-on-error-container text-[11px] cursor-pointer">
                    حذف لوگو
                  </button>
                )}
              </div>
            </div>

            {/* Section Ordering + Column Ordering */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-light-outline-variant">
              <span className="font-bold">ترتیب بخش‌های برگه فاکتور:</span>
              {sectionOrder.map((sec, idx) => (
                <div key={sec} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]">
                  <span>{SECTION_LABELS[sec]}</span>
                  <button type="button" onClick={() => moveSection(idx, -1)} className="px-0.5 cursor-pointer">‹</button>
                  <button type="button" onClick={() => moveSection(idx, 1)} className="px-0.5 cursor-pointer">›</button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold">ستون‌های جدول فاکتور:</span>
              {invoiceSettings.columnOrder.map((col, idx) => (
                <div key={col.key} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]">
                  <input
                    type="checkbox"
                    checked={col.visible}
                    onChange={(e) => {
                      const next = invoiceSettings.columnOrder.map((c) =>
                        c.key === col.key ? { ...c, visible: e.target.checked } : c
                      );
                      onUpdateInvoiceSettings({ ...invoiceSettings, columnOrder: next });
                    }}
                  />
                  <span>{col.label}</span>
                  <button type="button" onClick={() => moveInvoiceCol(idx, -1)} className="px-0.5 cursor-pointer">‹</button>
                  <button type="button" onClick={() => moveInvoiceCol(idx, 1)} className="px-0.5 cursor-pointer">›</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: Local Snapshots Manager + JSON Backup & Demo Reset */}
        {activeTab === 'backup' && (
          <div className="flex flex-col gap-3 text-[12px]">
            {userPrefs.permissions.canManageBackups ? (
              <>
            <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2.5">
              <div className="font-bold">پوشهٔ کاری مستقل این دستگاه</div>
              <div className="text-[11px] text-light-on-surface-variant">هر دستگاه پوشهٔ خودش را انتخاب می‌کند. نسخهٔ کامل داده‌های کاری به‌صورت JSON و بدون رمزگذاری در فایل hesab-workspace.json ذخیره می‌شود؛ پوشه‌ای خصوصی انتخاب کنید. IndexedDB همچنان مخزن عملیاتی برنامه است.</div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={"px-2 py-1 rounded-lg text-[11px] font-semibold " + (workspaceFolderStatus.connected && workspaceFolderStatus.permission === "granted" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800")}>{workspaceFolderStatus.connected ? 'پوشه: ' + (workspaceFolderStatus.folderName || 'متصل') + ' · مجوز: ' + workspaceFolderStatus.permission : workspaceFolderStatus.supported ? 'پوشه‌ای انتخاب نشده' : 'انتخاب پوشه در این مرورگر پشتیبانی نمی‌شود'}</span>
                <button type="button" disabled={folderBusy || !workspaceFolderStatus.supported} onClick={handleSaveToLocalFolder} className="px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-50">{workspaceFolderStatus.connected ? 'تغییر پوشه' : 'انتخاب پوشهٔ کاری'}</button>
                <button type="button" disabled={folderBusy || !workspaceFolderStatus.connected} onClick={handleSyncWorkspaceFolderNow} className="px-3 py-1.5 rounded-lg bg-light-tertiary text-white font-semibold disabled:opacity-50">ذخیرهٔ فوری</button>
                <button type="button" disabled={folderBusy || !workspaceFolderStatus.connected} onClick={async () => { await disconnectWorkspaceFolder(); setWorkspaceFolderStatus(await getWorkspaceFolderStatus()); setExternalFolderSnapshot(null); setBackupNotice('اتصال پوشهٔ این دستگاه قطع شد؛ داده‌های محلی برنامه حذف نشدند.'); }} className="px-3 py-1.5 rounded-lg border border-light-outline-variant disabled:opacity-50">قطع اتصال</button>
              </div>
              {externalFolderSnapshot && <div className="rounded-lg border border-amber-400/60 bg-amber-50 dark:bg-amber-950/20 p-3 space-y-2"><div className="font-semibold text-amber-800 dark:text-amber-200">تغییر بیرونی در فایل پوشه شناسایی شد.</div><div className="text-[11px]">این نسخه خودکار وارد فضای کاری نشده؛ بازیابی نسخهٔ کامل ممکن است داده‌های فعلی را جایگزین کند.</div><button type="button" disabled={folderBusy} onClick={handleImportExternalFolderSnapshot} className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-semibold disabled:opacity-50">بررسی و بازیابی نسخهٔ پوشه</button></div>}
            </div>
            <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold">نقاط بازگشت محلی (Local Snapshots)</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    ذخیره و بازگردانی سریع وضعیت فعلی اسناد و فاکتورها در حافظه مرورگر
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                  <input
                    type="text"
                    value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="برچسب اسنپ‌شات (مثلاً پایان آذر)"
                    className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onCreateSnapshot(snapshotLabel.trim() || `اسنپ‌شات ${toPersianDigits(snapshots.length + 1)}`);
                      setSnapshotLabel('');
                    }}
                    className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer shrink-0"
                  >
                    + ثبت اسنپ‌شات
                  </button>
                </div>
              </div>
              {snapshots.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {snapshots.map((sn) => (
                    <div key={sn.id} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white/80 dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]">
                      <div>
                        <span className="font-bold">{sn.label}</span> · {sn.createdAt} ({toPersianDigits(sn.journalCount)} سند، {toPersianDigits(sn.invoiceCount)} فاکتور)
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={async () => {
                          if (window.confirm(`بازیابی «${sn.label}» اطلاعات حسابداری فعلی این دستگاه را با وضعیت ثبت‌شده در این اسنپ‌شات جایگزین می‌کند. ابتدا از وضعیت فعلی بکاپ دارید؟`) && await onRestoreSnapshot(sn)) onNotify('اسنپ‌شات با موفقیت بازیابی شد.');
                        }} className="px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold cursor-pointer">
                          بازیابی
                        </button>
                        <button type="button" onClick={() => {
                          if (window.confirm(`اسنپ‌شات «${sn.label}» برای همیشه از این دستگاه حذف شود؟ این کار داده‌های حسابداری جاری را تغییر نمی‌دهد.`)) onDeleteSnapshot(sn.id);
                        }} className="px-2 py-0.5 rounded bg-light-error-container text-light-on-error-container cursor-pointer">
                          حذف
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <AutoSnapshotsPanel onRestoreJson={onImportBackup} onNotify={onNotify} />

            <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold">دریافت نسخه پشتیبان کامل (JSON)</div>
                <div className="text-[11px] text-light-on-surface-variant">
                  شامل تمامی اسناد، فاکتورها، چک‌ها، انبار FIFO، دارایی‌ها، نرخ ارز و تنظیمات کاربر
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleDownloadJsonBackup} className="px-3.5 py-2 rounded-xl bg-light-primary text-white font-semibold cursor-pointer">
                  دانلود فایل پشتیبان JSON
                </button>
              </div>
            </div>

            {/* Encrypted Offline Backup Section */}
            <div className="p-4 rounded-xl bg-indigo-600/10 border border-indigo-500/25 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-indigo-600 dark:text-indigo-300">enhanced_encryption</span>
                    <span>پشتیبان آفلاین رمزگذاری‌شده (AES-256-GCM + PBKDF2)</span>
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    خروجی امن با رمز عبور دلخواه (.bhesab.enc.json) برای نگهداری در حافظه جانبی یا فضای ابری
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  dir="ltr"
                  value={backupPassphrase}
                  onChange={(e) => setBackupPassphrase(e.target.value)}
                  placeholder="رمز عبور رمزگذاری (حداقل ۸ کاراکتر)"
                  className="w-full sm:flex-1 min-w-0 sm:min-w-[200px] px-3 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[12px]"
                />
                <button
                  type="button"
                  onClick={handleDownloadEncryptedBackup}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
                >
                  دانلود بکاپ رمزگذاری‌شده
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-sky-600/10 border border-sky-500/25 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold">پشتیبان ابری رمزگذاری‌شدهٔ Supabase</div>
                  <div className="text-[11px] text-light-on-surface-variant">فقط envelope رمزگذاری‌شدهٔ AES-GCM ذخیره می‌شود؛ Supabase در همگام‌سازی زنده یا نگهداری دادهٔ عملیاتی نقشی ندارد.</div>
                </div>
                <span className={`px-2 py-1 rounded-lg text-[10px] font-semibold ${cloudSession ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {cloudSession ? 'اتصال امن فعال' : 'متصل نیست'}
                </span>
              </div>
              {!cloudSession ? (
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                  <select
                    value={cloudDeviceId}
                    onChange={(event) => setCloudDeviceId(event.target.value as SharedDeviceId)}
                    className="min-w-0 px-3 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                    aria-label="جایگاه دستگاه پشتیبان ابری"
                  >
                    {SHARED_DEVICE_OPTIONS.map((device) => <option key={device.id} value={device.id}>{device.label}</option>)}
                  </select>
                  <input
                    type="password"
                    dir="ltr"
                    value={cloudAccessPassword}
                    onChange={(event) => setCloudAccessPassword(event.target.value)}
                    placeholder="رمز اتصال فضای پشتیبان"
                    className="min-w-0 px-3 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                  <button type="button" disabled={cloudBusy || cloudAccessPassword.trim().length < 8} onClick={handleConnectCloudBackup} className="px-3 py-1.5 rounded-lg bg-sky-700 text-white font-semibold disabled:opacity-50">
                    اتصال
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-light-on-surface-variant">دستگاه: {SHARED_DEVICE_OPTIONS.find((device) => device.id === cloudSession.deviceId)?.label ?? cloudSession.deviceLabel}</span>
                  <button type="button" disabled={cloudBusy} onClick={handleDisconnectCloudBackup} className="px-3 py-1.5 rounded-lg border border-light-outline-variant disabled:opacity-50">قطع اتصال</button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={cloudBusy || !cloudSession || backupPassphrase.trim().length < 8} onClick={handleUploadCloudBackup} className="px-3.5 py-1.5 rounded-lg bg-sky-700 text-white font-semibold disabled:opacity-50">
                  ذخیرهٔ بکاپ رمزگذاری‌شده
                </button>
                <button type="button" disabled={cloudBusy || !cloudSession || backupPassphrase.trim().length < 4} onClick={handleRestoreCloudBackup} className="px-3.5 py-1.5 rounded-lg border border-sky-700 text-sky-800 dark:text-sky-200 font-semibold disabled:opacity-50">
                  بازیابی بکاپ ابری
                </button>
                {cloudBusy && <span className="text-[11px] self-center">در حال انجام…</span>}
              </div>
              {cloudNotice && <div role="status" className="text-[11px] font-semibold text-sky-800 dark:text-sky-200">{cloudNotice}</div>}
            </div>

            <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold">بازیابی اطلاعات از فایل پشتیبان (JSON یا رمزگذاری‌شده)</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    تشخیص خودکار فایل‌های استاندارد JSON و فایل‌های رمزگذاری‌شده (.bhesab.enc.json)
                  </div>
                </div>
                <label className="px-4 py-2 rounded-xl bg-light-tertiary text-white font-semibold cursor-pointer">
                  انتخاب فایل پشتیبان
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = async () => {
                        if (typeof reader.result !== 'string') return;
                        const filterSnapshotJson = (rawText: string) => {
                          try {
                            const obj = JSON.parse(rawText) as Record<string, unknown>;
                            if (!obj || typeof obj !== 'object') return rawText;
                            const allSelected = Object.values(restoreScope).every(Boolean);
                            if (allSelected) return rawText;
                            const cloned = { ...obj };
                            if (!restoreScope.journals) delete cloned.journals;
                            if (!restoreScope.invoices) delete cloned.invoices;
                            if (!restoreScope.inventory) {
                              delete cloned.inventory;
                              delete cloned.movements;
                              delete cloned.fifoLayers;
                            }
                            if (!restoreScope.cheques) {
                              delete cloned.cheques;
                              delete cloned.bankTxs;
                              delete cloned.bankReconciliation;
                            }
                            if (!restoreScope.parties) { delete cloned.parties; delete cloned.followupNotes; }
                            if (!restoreScope.settings) {
                              delete cloned.company;
                              delete cloned.invoiceSettings;
                              delete cloned.userPrefs;
                            }
                            return JSON.stringify(cloned);
                          } catch {
                            return rawText;
                          }
                        };
                        try {
                          const parsed = JSON.parse(reader.result);
                          if (isEncryptedBackupEnvelope(parsed)) {
                            if (restorePassphrase.trim().length >= 4) {
                              const plain = await decryptBackupPayload(parsed, restorePassphrase);
                              if (!window.confirm('بازیابی این فایل، بخش‌های انتخاب‌شده از داده‌های فعلی را جایگزین می‌کند. رکوردهایی که حذف آن‌ها قبلاً بین دستگاه‌ها ثبت شده، برای جلوگیری از بازگشت ناخواسته همچنان حذف‌شده می‌مانند. قبل از ادامه مطمئن شوید نسخهٔ پشتیبان دارید. ادامه می‌دهید؟')) return;
                              const restored = await onImportBackup(filterSnapshotJson(plain));
                              if (restored === true) {
                                setPendingEncryptedRaw(null);
                                setBackupNotice('فایل رمزگذاری‌شده رمزگشایی و بازیابی شد.');
                              } else if (restored === 'partial') {
                                setPendingEncryptedRaw(null);
                                setBackupNotice('داده‌های اصلی در مخزن پایدار ثبت شدند، اما همگام‌سازی نسخهٔ مرورگر کامل نشد؛ داده‌های سایت را پاک نکنید.');
                              } else {
                                setBackupNotice('بازیابی انجام نشد؛ داده‌های قبلی حفظ شدند.');
                              }
                            } else {
                              setPendingEncryptedRaw(reader.result);
                              setBackupNotice('فایل رمزگذاری‌شده شناسایی شد؛ لطفاً رمز عبور فایل را وارد و تایید کنید.');
                            }
                          } else {
                            if (!window.confirm('بازیابی این فایل، بخش‌های انتخاب‌شده از داده‌های فعلی را جایگزین می‌کند. رکوردهایی که حذف آن‌ها قبلاً بین دستگاه‌ها ثبت شده، برای جلوگیری از بازگشت ناخواسته همچنان حذف‌شده می‌مانند. قبل از ادامه مطمئن شوید نسخهٔ پشتیبان دارید. ادامه می‌دهید؟')) return;
                            const restored = await onImportBackup(filterSnapshotJson(reader.result));
                            if (restored === true) {
                              setPendingEncryptedRaw(null);
                              setBackupNotice('فایل پشتیبان با موفقیت بازیابی شد.');
                            } else if (restored === 'partial') {
                              setPendingEncryptedRaw(null);
                              setBackupNotice('داده‌های اصلی در مخزن پایدار ثبت شدند، اما همگام‌سازی نسخهٔ مرورگر کامل نشد؛ داده‌های سایت را پاک نکنید.');
                            } else {
                              setBackupNotice('بازیابی انجام نشد؛ داده‌های قبلی حفظ شدند.');
                            }
                          }
                        } catch (err) {
                          const msg = err instanceof Error ? err.message : 'فایل JSON معتبر نیست یا رمز عبور نادرست است.';
                          setBackupNotice(msg);
                          onNotify(msg);
                        }
                      };
                      reader.readAsText(f);
                    }}
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-[11px]">
                <span className="font-semibold text-light-on-surface-variant">بازیابی انتخابی بخش‌ها:</span>
                {([
                  { key: 'journals', label: 'اسناد' },
                  { key: 'invoices', label: 'فاکتورها' },
                  { key: 'inventory', label: 'انبار و FIFO' },
                  { key: 'cheques', label: 'چک و بانک' },
                  { key: 'parties', label: 'طرف‌حساب‌ها' },
                  { key: 'settings', label: 'تنظیمات' },
                ] as const).map((m) => (
                  <label key={m.key} className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={restoreScope[m.key]}
                      onChange={(e) =>
                        setRestoreScope((prev) => ({ ...prev, [m.key]: e.target.checked }))
                      }
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
              {pendingEncryptedRaw && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant">
                  <input
                    type="password"
                    dir="ltr"
                    value={restorePassphrase}
                    onChange={(e) => setRestorePassphrase(e.target.value)}
                    placeholder="رمز عبور فایل رمزگذاری‌شده..."
                    className="w-full sm:flex-1 min-w-0 sm:min-w-[200px] px-3 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const env = JSON.parse(pendingEncryptedRaw);
                        const plain = await decryptBackupPayload(env, restorePassphrase);
                        if (!window.confirm('بازیابی این فایل، بخش‌های انتخاب‌شده از داده‌های فعلی را جایگزین می‌کند. رکوردهایی که حذف آن‌ها قبلاً بین دستگاه‌ها ثبت شده، برای جلوگیری از بازگشت ناخواسته همچنان حذف‌شده می‌مانند. قبل از ادامه مطمئن شوید نسخهٔ پشتیبان دارید. ادامه می‌دهید؟')) return;
                        const parsedPlain = JSON.parse(plain) as Record<string, unknown>;
                        const allSelected = Object.values(restoreScope).every(Boolean);
                        const selectedPlain = allSelected ? plain : (() => {
                          const cloned = { ...parsedPlain };
                          if (!restoreScope.journals) delete cloned.journals;
                          if (!restoreScope.invoices) delete cloned.invoices;
                          if (!restoreScope.inventory) { delete cloned.inventory; delete cloned.movements; delete cloned.fifoLayers; }
                          if (!restoreScope.cheques) { delete cloned.cheques; delete cloned.bankTxs; delete cloned.bankReconciliation; }
                          if (!restoreScope.parties) { delete cloned.parties; delete cloned.followupNotes; }
                          if (!restoreScope.settings) { delete cloned.company; delete cloned.invoiceSettings; delete cloned.userPrefs; }
                          return JSON.stringify(cloned);
                        })();
                        const restored = await onImportBackup(selectedPlain);
                        if (restored === true) {
                          setPendingEncryptedRaw(null);
                          setRestorePassphrase('');
                          setBackupNotice('بکاپ رمزگذاری‌شده با موفقیت بازیابی شد.');
                        } else if (restored === 'partial') {
                          setPendingEncryptedRaw(null);
                          setRestorePassphrase('');
                          setBackupNotice('داده‌های اصلی در مخزن پایدار ثبت شدند، اما همگام‌سازی نسخهٔ مرورگر کامل نشد؛ داده‌های سایت را پاک نکنید.');
                        } else {
                          setBackupNotice('بازیابی انجام نشد؛ داده‌های قبلی حفظ شدند.');
                        }
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : 'رمز عبور اشتباه است.';
                        setBackupNotice(msg);
                        onNotify(msg);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                  >
                    رمزگشایی و بازیابی
                  </button>
                </div>
              )}
              {backupNotice && (
                <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                  {backupNotice}
                </div>
              )}
            </div>

              </>
            ) : (
              <div className="p-4 rounded-xl bg-light-surface-container-low border border-light-outline-variant text-[12px]">
                این نقش اجازه ایجاد، بررسی یا بازیابی نسخه پشتیبان را ندارد.
              </div>
            )}
            <div className={userPrefs.permissions.canManageSettings ? "space-y-3" : "hidden"}>
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
              <div className="font-bold">بازنشانی انتخابی بخش‌ها (Selective Reset Center)</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => { if (window.confirm('فقط فاکتورها و نشان‌گذاری‌های آن‌ها با داده‌های نمونه جایگزین می‌شوند. قبل از ادامه نسخهٔ پشتیبان دارید؟')) onSelectiveReset('invoices'); }}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold cursor-pointer"
                >
                  بازنشانی فقط فاکتورها
                </button>
                <button
                  type="button"
                  onClick={() => { if (window.confirm('اسناد حسابداری و قالب‌های سند با داده‌های نمونه جایگزین می‌شوند. قبل از ادامه نسخهٔ پشتیبان دارید؟')) onSelectiveReset('journals'); }}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold cursor-pointer"
                >
                  بازنشانی فقط اسناد حسابداری
                </button>
                <button
                  type="button"
                  onClick={() => { if (window.confirm('تنظیمات شرکت، کاربر و فاکتور به حالت پیش‌فرض برمی‌گردند. ادامه می‌دهید؟')) onSelectiveReset('settings'); }}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold cursor-pointer"
                >
                  بازنشانی تنظیمات و قالب فاکتور
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-light-error-container/50 border border-light-error/30 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-light-on-error-container">بازنشانی داده‌ها به حالت پیش‌فرض نمونه</div>
                <div className="text-[11px] text-light-on-error-container/80">
                  تمامی تغییرات محلی پاک شده و داده‌های استاندارد {toPersianDigits(company.fiscalYear)} بازیابی می‌شوند.
                </div>
              </div>
              <button type="button" onClick={() => { if (window.confirm('هشدار: همهٔ داده‌های محلی، اسنپ‌شات‌ها، صف همگام‌سازی و جفت‌سازی دستگاه‌ها پاک می‌شوند و برنامه به داده‌های نمونه برمی‌گردد. این کار قابل بازگشت نیست. فقط پس از تهیهٔ بکاپ ادامه دهید.')) onResetDemo(); }} className="px-4 py-2 rounded-xl bg-light-error text-white font-semibold cursor-pointer">
                بازنشانی کامل برنامه
              </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: P2P 3-Device Mesh, Render Quality, Render Rate, Virtual Scroll & Offline PWA */}
        {activeTab === 'p2p' && (
          <div className="flex flex-col gap-3 text-[12px]">
            <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2.5">
              <div className="font-bold">تنظیمات کیفیت رندر، نرخ فریم و اسکرول مجازی</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer">
                  <div>
                    <div className="font-bold">حداکثر کیفیت بصری (Glass + Aura)</div>
                    <div className="text-[10.5px] text-light-on-surface-variant">مناسب نمایشگرهای ۶۰ تا ۱۲۰ هرتز</div>
                  </div>
                  <input
                    type="radio"
                    name="renderQuality"
                    checked={(userPrefs.renderQuality ?? 'max_quality') === 'max_quality'}
                    onChange={() => onUpdateUserPrefs({ ...userPrefs, renderQuality: 'max_quality' as RenderQualityMode })}
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer">
                  <div>
                    <div className="font-bold">حداکثر سرعت و مصرف کم باطری</div>
                    <div className="text-[10.5px] text-light-on-surface-variant">کاهش افکت محوشدگی (Backdrop Blur)</div>
                  </div>
                  <input
                    type="radio"
                    name="renderQuality"
                    checked={userPrefs.renderQuality === 'max_performance'}
                    onChange={() => onUpdateUserPrefs({ ...userPrefs, renderQuality: 'max_performance' as RenderQualityMode })}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">نرخ نوسازی رابط کاربری (Render Rate)</span>
                  <select
                    value={userPrefs.renderRate ?? 'auto'}
                    onChange={(e) =>
                      onUpdateUserPrefs({ ...userPrefs, renderRate: e.target.value as RenderRateMode })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  >
                    <option value="auto">خودکار تطبیقی (Adaptive)</option>
                    <option value="60fps">استاندارد ۶۰ هرتز (پایدار)</option>
                    <option value="high_refresh">نرخ بالا ۱۲۰ هرتز+ (فوق‌روان)</option>
                  </select>
                </label>
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer">
                  <div>
                    <div className="font-bold">اسکرول مجازی جداول بزرگ (Virtual Scrolling)</div>
                    <div className="text-[10.5px] text-light-on-surface-variant">بهینه‌سازی رندر بالای ۵٬۰۰۰ ردیف</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(userPrefs.virtualScrollEnabled)}
                    onChange={(e) =>
                      onUpdateUserPrefs({ ...userPrefs, virtualScrollEnabled: e.target.checked })
                    }
                  />
                </label>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold">همگام‌سازی شبکه مش ۳-دستگاهی (P2P Mesh + WebCrypto)</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    جفت‌سازی متقابل با کلید غیرقابل‌استخراج ({meshIdentity?.algorithm ?? 'Ed25519'})، چالش تک‌مصرف ۱۵ دقیقه‌ای و همگام‌سازی بی‌درنگ
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    broadcastMeshPacket({
                      type: 'PING',
                      fromDeviceId: meshIdentity?.deviceId,
                      fromName: userPrefs.deviceName || 'ایستگاه حسابداری',
                      sentAt: new Date().toISOString(),
                    });
                    onNotify('پالس همگام‌سازی P2P در شبکه تب‌های محلی ارسال شد.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
                >
                  ارسال پالس همگام‌سازی بین تب‌ها
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">نام ایستگاه کاری در شبکه</span>
                  <input
                    type="text"
                    value={userPrefs.deviceName ?? 'ایستگاه اصلی مدیریت'}
                    onChange={(e) => onUpdateUserPrefs({ ...userPrefs, deviceName: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">سیاست حل تعارض همگام‌سازی (Conflict Policy)</span>
                  <select
                    value={userPrefs.p2pConflictPolicy ?? 'lww'}
                    onChange={(e) =>
                      onUpdateUserPrefs({ ...userPrefs, p2pConflictPolicy: e.target.value as ConflictPolicy })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  >
                    <option value="lww">آخرین تغییر برنده (Last-Write-Wins)</option>
                    <option value="manual">بررسی دستی مدیر مالی</option>
                    <option value="server_wins">اولویت با ایستگاه اصلی</option>
                  </select>
                </label>
              </div>

              {/* Local Device Cryptographic Identity & Reciprocal Pairing Controls */}
              <div className="p-3 rounded-xl bg-white/85 dark:bg-dark-surface-container-low border border-light-outline-variant space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-[11px] font-bold">هویت رمزنگاری این دستگاه (IndexedDB WebCrypto)</div>
                    <div className="text-[10.5px] font-mono text-light-on-surface-variant" dir="ltr">
                      ID: {meshIdentity?.deviceId ?? '...'} · SHA-256: {meshIdentity?.fingerprint ?? '...'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const ch = await createPairingInvitationChallenge(
                          userPrefs.deviceName || 'ایستگاه اصلی مدیریت'
                        );
                        const raw = JSON.stringify(ch);
                        setGeneratedChallengeJson(raw);
                        setGeneratedOfferJson('');
                        setMeshPairingMsg('کد دعوت تک‌مصرف (معتبر تا ۱۵ دقیقه) ساخته شد؛ در دستگاه دوم وارد کنید.');
                        try {
                          await navigator.clipboard.writeText(raw);
                        } catch {
                          // clipboard optional
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      + ساخت کد دعوت ۱۵ دقیقه‌ای
                    </button>
                    {role !== 'supervisor' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const nextId = await rotateLocalMeshIdentity();
                        setMeshIdentity(nextId);
                        setMeshPairingMsg(`چرخش کلید انجام شد. اثر انگشت جدید: ${nextId.fingerprint}`);
                        onNotify('کلید هویت شبکه مش با موفقیت چرخش یافت.');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-light-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                    >
                      چرخش کلید هویت (Rotate)
                    </button>
                    )}
                  </div>
                </div>

                {generatedChallengeJson && (
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                      گام ۱ (کد دعوت آماده کپی — تک‌مصرف):
                    </div>
                    <textarea
                      readOnly
                      dir="ltr"
                      rows={2}
                      value={generatedChallengeJson}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[10px]"
                    />
                  </div>
                )}

                {generatedOfferJson && (
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300">
                      گام ۲ (پاسخ امضاشده این دستگاه برای ارسال به دستگاه دعوت‌کننده):
                    </div>
                    <textarea
                      readOnly
                      dir="ltr"
                      rows={2}
                      value={generatedOfferJson}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[10px]"
                    />
                  </div>
                )}

                <div className="space-y-1.5 pt-1 border-t border-light-outline-variant/60">
                  <div className="text-[11px] font-bold">اتصال به دستگاه همتا (وارد کردن کد دعوت یا پاسخ همتا)</div>
                  <textarea
                    dir="ltr"
                    rows={2}
                    value={incomingHandshakeJson}
                    onChange={(e) => setIncomingHandshakeJson(e.target.value)}
                    placeholder='کد JSON دعوت (challenge) یا پاسخ همتا (offer) را اینجا جای‌گذاری کنید...'
                    className="w-full p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[10.5px]"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const parsed = JSON.parse(incomingHandshakeJson.trim());
                          if (parsed.kind === 'challenge') {
                            const { offer, peer } = await respondToPairingChallenge(
                              incomingHandshakeJson.trim(),
                              userPrefs.deviceName || 'ایستگاه کاری همتا'
                            );
                            setGeneratedOfferJson(JSON.stringify(offer));
                            setPairedPeers(await loadPairedPeersFromIdb());
                            setIncomingHandshakeJson('');
                            setMeshPairingMsg(
                              `چالش دستگاه «${peer.deviceName}» تایید شد! متن پاسخ بالا را در دستگاه اول ثبت کنید.`
                            );
                            setMeshPairingMsg(`پاسخ دستگاه «${peer.deviceName}» آماده شد؛ دستگاه دعوت‌کننده پس از تایید پاسخ، snapshot اولیه را ارسال می‌کند.`);
                          } else if (parsed.kind === 'offer') {
                            const peer = await acceptPairingResponderOffer(incomingHandshakeJson.trim());
                            setPairedPeers(await loadPairedPeersFromIdb());
                            setIncomingHandshakeJson('');
                            setGeneratedChallengeJson('');
                            setMeshPairingMsg(`جفت‌سازی متقابل با دستگاه «${peer.deviceName}» تکمیل شد.`);
                            onNotify(`دستگاه ${peer.deviceName} به شبکه مش متصل شد.`);
                            try {
                              await onPeerPaired?.(peer.deviceId);
                              setMeshPairingMsg(`جفت‌سازی با «${peer.deviceName}» تکمیل شد؛ snapshot اولیه در صف ارسال مستقیم قرار گرفت.`);
                            } catch (snapshotError) {
                              setMeshPairingMsg(`جفت‌سازی انجام شد؛ اما snapshot اولیه در صف قرار نگرفت: ${snapshotError instanceof Error ? snapshotError.message : 'خطای نامشخص'}`);
                            }
                          } else {
                            setMeshPairingMsg('نوع بسته ناشناخته است؛ کد challenge یا offer معتبر وارد کنید.');
                          }
                        } catch (err) {
                          setMeshPairingMsg(
                            err instanceof Error ? err.message : 'خطا در بررسی کد جفت‌سازی P2P'
                          );
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      تایید و اجرای دست‌دادن رمزنگاری (Handshake)
                    </button>
                    {meshPairingMsg && (
                      <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                        {meshPairingMsg}
                      </span>
                    )}
                  </div>
                </div>


                {/* Direct WebRTC connection: exchange offer/answer text over QR, messaging, or local file. */}
                <div className="p-3 rounded-xl bg-white/85 dark:bg-dark-surface-container-low border border-light-outline-variant space-y-2.5">
                  <div className="font-bold text-[11px]">اتصال مستقیم رمزگذاری‌شده بین دستگاه‌ها (WebRTC)</div>
                  <div className="text-[10.5px] text-light-on-surface-variant">
                    پیشنهاد و پاسخ اتصال را بین دو دستگاه جفت‌شده جابه‌جا کنید. پس از برقراری DataChannel، تغییرات مستقیم ارسال می‌شوند. برای شبکه‌های جدا یا NAT، ICE/STUN قابل‌دسترسی در همان شبکهٔ داخلی باید در VITE_P2P_ICE_SERVERS تنظیم شود؛ بدون آن معمولاً فقط مسیر LAN یا IP عمومیِ قابل‌دسترسی کار می‌کند. TURN رله‌ای لازم برای بعضی NATهاست و در این معماری فعال نشده است.
                  </div>
                  <textarea value={peerSignalInput} onChange={(e) => setPeerSignalInput(e.target.value)} rows={3} dir="ltr"
                    placeholder="کد اتصال دستگاه مقابل را اینجا وارد کنید"
                    className="w-full p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[10px]" />
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" disabled={!meshIdentity?.deviceId || !peerSignalInput.trim()}
                      onClick={async () => {
                        try {
                          const signal = JSON.parse(peerSignalInput) as { kind?: string; fromDeviceId?: string };
                          if (signal.kind === 'answer') {
                            await acceptPeerAnswer(peerSignalInput.trim(), meshIdentity!.deviceId);
                            setPeerTransportStatus('پاسخ پذیرفته شد؛ در حال برقراری اتصال مستقیم...');
                          } else if (signal.kind === 'offer') {
                            const peer = pairedPeers.find((item) => item.deviceId === signal.fromDeviceId && item.status === 'paired');
                            if (!peer) throw new Error('دستگاه فرستنده در فهرست دستگاه‌های جفت‌شده نیست.');
                            const answer = await acceptPeerOffer(peerSignalInput.trim(), {
                              localDeviceId: meshIdentity!.deviceId,
                              localDeviceName: userPrefs.deviceName || userPrefs.displayName || 'مدیر',
                              remoteDeviceId: peer.deviceId,
                              sharedToken: peer.inboundToken,
                            });
                            setPeerSignalOutput(answer);
                            setPeerTransportStatus('پاسخ ساخته شد؛ آن را به دستگاه پیشنهاددهنده برگردانید.');
                          } else {
                            throw new Error('کد واردشده پیشنهاد یا پاسخ معتبر WebRTC نیست.');
                          }
                        } catch (err) {
                          setPeerTransportStatus(err instanceof Error ? err.message : 'برقراری اتصال مستقیم ناموفق بود.');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold disabled:opacity-40">
                      پردازش پیشنهاد / پاسخ
                    </button>
                    <button type="button" disabled={!peerSignalOutput}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(peerSignalOutput);
                          setPeerTransportStatus('کد پاسخ در کلیپ‌بورد کپی شد.');
                        } catch {
                          setPeerTransportStatus('کپی خودکار ممکن نیست؛ متن پاسخ را دستی انتخاب و کپی کنید.');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold disabled:opacity-40">
                      کپی پاسخ اتصال
                    </button>
                  </div>
                  {peerSignalOutput && <textarea value={peerSignalOutput} readOnly rows={3} dir="ltr"
                    className="w-full p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[10px]" />}
                  {peerTransportStatus && <div className="text-[10.5px] font-semibold text-indigo-700 dark:text-indigo-300">{peerTransportStatus}</div>}
                </div>

                {/* Paired Peers List */}
                {pairedPeers.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-light-outline-variant/60">
                    <div className="text-[11px] font-bold">
                      دستگاه‌های جفت‌شده ({toPersianDigits(pairedPeers.filter((p) => p.status === 'paired').length)} فعال)
                    </div>
                    {pairedPeers.map((peer) => (
                      <div
                        key={peer.deviceId}
                        className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                      >
                        <div>
                          <div className="font-bold flex items-center gap-1.5">
                            <span>{peer.deviceName}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] ${
                                peer.status === 'paired'
                                  ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-600/15 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {peer.status === 'paired'
                                ? 'متصل'
                                : peer.revocationPendingSync
                                ? 'لغو در انتظار همگام‌سازی'
                                : 'لغوشده'}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-light-on-surface-variant" dir="ltr">
                            {peer.deviceId} · {peer.fingerprint}
                          </div>
                        </div>
                        {peer.status === 'paired' && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  if (!meshIdentity?.deviceId) throw new Error('هویت رمزنگاری دستگاه آماده نیست.');
                                  const offer = await createPeerOffer({
                                    localDeviceId: meshIdentity.deviceId,
                                    localDeviceName: userPrefs.deviceName || userPrefs.displayName || 'مدیر',
                                    remoteDeviceId: peer.deviceId,
                                    sharedToken: peer.outboundToken,
                                  });
                                  setPeerSignalOutput(offer);
                                  setPeerTransportStatus('پیشنهاد اتصال برای ' + peer.deviceName + ' ساخته شد؛ آن را به دستگاه مقابل منتقل کنید.');
                                } catch (err) {
                                  setPeerTransportStatus(err instanceof Error ? err.message : 'ساخت پیشنهاد اتصال ناموفق بود.');
                                }
                              }}
                              className="px-2 py-1 rounded bg-indigo-600 text-white text-[10.5px] font-semibold cursor-pointer"
                            >
                              پیشنهاد اتصال مستقیم
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const now = new Date().toISOString();
                                await savePairedPeerToIdb({ ...peer, lastHealthCheckAt: now });
                                broadcastMeshPacket({
                                  type: 'HEALTH_PING',
                                  fromDeviceId: meshIdentity?.deviceId,
                                  fromName: userPrefs.deviceName || 'ایستگاه اصلی',
                                  targetDeviceId: peer.deviceId,
                                  sentAt: now,
                                });
                                setPairedPeers(await loadPairedPeersFromIdb());
                                onNotify(`تست سلامت به ${peer.deviceName} ارسال شد.`);
                              }}
                              className="px-2 py-1 rounded bg-light-tertiary text-white text-[10.5px] font-semibold cursor-pointer"
                            >
                              تست سلامت
                            </button>
                            {role !== 'supervisor' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await revokePairedPeerInIdb(peer.deviceId, false);
                                broadcastMeshPacket({
                                  type: 'REVOKE_PEER',
                                  fromDeviceId: meshIdentity?.deviceId,
                                  fromName: userPrefs.deviceName || 'ایستگاه اصلی',
                                  targetDeviceId: peer.deviceId,
                                  sentAt: new Date().toISOString(),
                                });
                                setPairedPeers(await loadPairedPeersFromIdb());
                                onNotify(`دسترسی دستگاه ${peer.deviceName} لغو شد.`);
                              }}
                              className="px-2 py-1 rounded bg-rose-600/15 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                            >
                              لغو اتصال
                            </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[11px]">تعارض‌های همگام‌سازی P2P</div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-light-on-surface-variant">{toPersianDigits(peerConflicts.length)} مورد نیازمند بررسی</span>
                  <button type="button" onClick={async () => setPeerConflicts(await listDurablePeerConflicts())} className="text-[10px] underline">تازه‌سازی</button>
                </div>
              </div>
              {peerConflicts.length === 0 ? (
                <div className="text-[10.5px] text-light-on-surface-variant">تعارض بازی برای بررسی ثبت نشده است.</div>
              ) : (
                <div className="space-y-2">
                  {peerConflicts.map((conflict) => (
                    <div key={conflict.id} className="rounded-lg border border-light-outline-variant bg-white/70 dark:bg-dark-surface-container p-2 space-y-2">
                      <div className="text-[10.5px] font-semibold">
                        {conflict.storageKey === '__batch__' ? 'بستهٔ چندبخشی حسابداری' : conflict.storageKey} · {conflict.fromName}
                      </div>
                      <div className="text-[10px] text-light-on-surface-variant">
                        نسخه محلی: {conflict.storageKey === '__batch__'
                          ? `${toPersianDigits(Object.keys((conflict.localPayload ?? {}) as Record<string, unknown>).length)} بخش`
                          : `${toPersianDigits(Array.isArray(conflict.localPayload) ? conflict.localPayload.length : 0)} رکورد`}
                        {' · '}
                        نسخه همتا: {conflict.storageKey === '__batch__'
                          ? `${toPersianDigits((((conflict.remotePayload as { changes?: unknown[] } | null)?.changes) ?? []).length)} بخش`
                          : Array.isArray(conflict.remotePayload)
                            ? `${toPersianDigits(conflict.remotePayload.length)} رکورد`
                            : conflict.remotePayload && typeof conflict.remotePayload === 'object' &&
                              Array.isArray((conflict.remotePayload as { payload?: unknown }).payload)
                              ? `${toPersianDigits((conflict.remotePayload as { payload: unknown[] }).payload.length)} رکورد + ${toPersianDigits(((conflict.remotePayload as { deletedRecords?: unknown[] }).deletedRecords ?? []).length)} حذف`
                              : conflict.storageKey === STORAGE_KEYS.bankReconciliation ? 'گزارش تطبیق بانکی' : 'تنظیمات مشترک'}
                      </div>
                      {role === 'supervisor' ? (
                        <div className="text-[10px] text-amber-700 dark:text-amber-300">این دستگاه فقط نسخه پشتیبان نگه می‌دارد؛ مدیر باید تعارض را بررسی و حل کند.</div>
                      ) : (
                      <div className="flex flex-wrap gap-2">
                        {(
                          conflict.storageKey === '__batch__'
                            ? (((conflict.remotePayload as { changes?: Array<{ deletedRecords?: unknown[] }> } | null)?.changes ?? [])
                                .some((change) => (change.deletedRecords?.length ?? 0) > 0))
                            : ((conflict.remotePayload as { deletedRecords?: unknown[] } | null)?.deletedRecords?.length ?? 0) > 0
                        ) ? (
                          <div className="text-[10px] text-amber-700 dark:text-amber-300 self-center">
                            حذف همتا قطعی است؛ برای جلوگیری از بازگشت ناخواستهٔ رکورد، نسخهٔ محلی با همین شناسه قابل اعمال نیست.
                          </div>
                        ) : (
                        <button
                          type="button"
                          disabled={peerConflictBusyId === conflict.id}
                          onClick={async () => {
                            setPeerConflictBusyId(conflict.id);
                            try {
                              await onResolvePeerConflict?.(conflict, 'local');
                              await resolveDurablePeerConflict(conflict.id, 'local');
                              setPeerConflicts(await listDurablePeerConflicts());
                              onNotify('نسخه محلی همین دستگاه حفظ شد و تعارض به‌عنوان بررسی‌شده ثبت شد.');
                            } catch (error) {
                              onNotify(error instanceof Error ? error.message : 'ثبت تصمیم تعارض ناموفق بود.');
                            } finally {
                              setPeerConflictBusyId(null);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-light-surface-container border border-light-outline-variant text-[10px] font-semibold disabled:opacity-50"
                        >
                          حفظ نسخه محلی
                        </button>
                        )}
                        <button
                          type="button"
                          disabled={peerConflictBusyId === conflict.id}
                          onClick={async () => {
                            setPeerConflictBusyId(conflict.id);
                            try {
                              if (!onResolvePeerConflict) throw new Error('حل تعارض از این نسخه پشتیبانی نمی‌شود.');
                              await onResolvePeerConflict(conflict, 'remote');
                              await resolveDurablePeerConflict(conflict.id, 'remote');
                              setPeerConflicts(await listDurablePeerConflicts());
                              onNotify('نسخه همتا اعمال شد و تعارض به‌عنوان بررسی‌شده ثبت شد.');
                            } catch (error) {
                              onNotify(error instanceof Error ? error.message : 'اعمال نسخه همتا ناموفق بود.');
                            } finally {
                              setPeerConflictBusyId(null);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-semibold disabled:opacity-50"
                        >
                          اعمال نسخه همتا
                        </button>
                      </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(userPrefs.nativeNotificationsEnabled)}
                    onChange={(e) => onUpdateUserPrefs({ ...userPrefs, nativeNotificationsEnabled: e.target.checked })}
                  />
                  <div>
                    <div className="font-bold">اعلان‌های سیستمی بومی (Desktop Notification)</div>
                    <div className="text-[10.5px] text-light-on-surface-variant">هشدار سررسید چک‌ها و اسناد</div>
                  </div>
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    if (typeof Notification === 'undefined') {
                      onNotify('مرورگر فعلی از اعلان بومی پشتیبانی نمی‌کند.');
                      return;
                    }
                    const perm = await Notification.requestPermission();
                    if (perm === 'granted') {
                      new Notification('بیلیون حساب', {
                        body: 'اعلان‌های بومی سررسید چک‌ها و سامانه مودیان فعال است.',
                      });
                      onUpdateUserPrefs({ ...userPrefs, nativeNotificationsEnabled: true });
                      onNotify('اعلان تستی بومی ارسال شد.');
                    } else {
                      onNotify('مجوز اعلان دسکتاپ صادر نشد؛ هشدارهای درون‌برنامه‌ای فعال هستند.');
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[10.5px] font-semibold shrink-0 cursor-pointer"
                >
                  تست اعلان
                </button>
              </div>
              <label className="flex items-center justify-between p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant cursor-pointer">
                <div>
                  <div className="font-bold">پشتیبان خودکار هنگام خروج از صفحه</div>
                  <div className="text-[10.5px] text-light-on-surface-variant">ذخیره آخرین اسنپ‌شات پیش از بستن تب</div>
                </div>
                <input
                  type="checkbox"
                  checked={userPrefs.autoBackupOnClose !== false}
                  onChange={(e) => onUpdateUserPrefs({ ...userPrefs, autoBackupOnClose: e.target.checked })}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-600/10 border border-emerald-600/25">
              <span>نسخه PWA هسته آفلاین بیلیون حساب: ۱.۴.۲ (به‌روز)</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (canInstallPwa && onInstallPwa) {
                      onInstallPwa();
                    } else {
                      onNotify('نصب آفلاین PWA از طریق گزینه Install / Add to Home Screen در نوار آدرس مرورگر در دسترس است.');
                    }
                  }}
                  className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
                >
                  نصب اپلیکیشن آفلاین (PWA)
                </button>
                <button
                  type="button"
                  onClick={() => onNotify('نسخه آفلاین PWA شما کاملاً به‌روز است (v1.4.2).')}
                  className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                >
                  بررسی دستی آپدیت PWA
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
