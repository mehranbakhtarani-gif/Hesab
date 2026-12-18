import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  adoptSyncWorkspaceIdentity,
  getOrCreateSyncIdentity,
  listSyncInboxRecords,
  readSyncOutboxSummary,
  resolveSyncInboxOperation,
  type HesabSyncIdentity,
} from '../data/workspaceRepository';
import {
  createHesabSyncCoordinator,
  type HesabSyncCoordinator,
} from '../data/syncCoordinator';
import type { SyncConflictChoice } from '../data/syncConflict';
import type { UserRoleId } from '../types';
import { MeshPeerTransport } from '../data/meshPeerTransport';
import { MeshSyncBridge } from '../data/meshSyncBridge';
import { fingerprintMeshPublicKey, getOrCreateMeshSigningIdentity, rotateMeshSigningIdentity } from '../data/meshDeviceIdentity';
import { createMeshPairingInvitation, createMeshPairingResponse, parseMeshPairingInvitation } from '../data/meshPairing';

interface SyncWorkspaceProps {
  currentRole: UserRoleId;
}

const STATUS_LABELS = {
  offline: 'آفلاین',
  ready: 'آماده اتصال',
  connecting: 'در حال اتصال',
  online: 'متصل',
  error: 'خطا',
} as const;

export const SyncWorkspace: React.FC<SyncWorkspaceProps> = ({ currentRole }) => {
  const [identity, setIdentity] = useState<HesabSyncIdentity | null>(null);
  const [workspaceInput, setWorkspaceInput] = useState('');
  const [peerInput, setPeerInput] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [status, setStatus] = useState<'offline' | 'ready' | 'connecting' | 'online' | 'error'>('offline');
  const [statusDetail, setStatusDetail] = useState('');
  const [inbox, setInbox] = useState<Awaited<ReturnType<typeof listSyncInboxRecords>>>([]);
  const [outbox, setOutbox] = useState({ pending: 0, retrying: 0, synced: 0, conflict: 0 });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const coordinatorRef = useRef<HesabSyncCoordinator | null>(null);
  const meshBridgeRef = useRef<MeshSyncBridge | null>(null);
  const meshRoundRunningRef = useRef(false);
  const [localMeshUrl, setLocalMeshUrl] = useState('');
  const [localMeshToken, setLocalMeshToken] = useState('');
  const [peerOneId, setPeerOneId] = useState('');
  const [peerOneUrl, setPeerOneUrl] = useState('');
  const [peerOneToken, setPeerOneToken] = useState('');
  const [peerTwoId, setPeerTwoId] = useState('');
  const [peerTwoUrl, setPeerTwoUrl] = useState('');
  const [peerTwoToken, setPeerTwoToken] = useState('');
  const [meshActive, setMeshActive] = useState(false);
  const [meshPublicKey, setMeshPublicKey] = useState('');
  const [pairingInvitation, setPairingInvitation] = useState('');
  const [pairingChallengeInput, setPairingChallengeInput] = useState('');
  const [pairingResponseOutput, setPairingResponseOutput] = useState('');
  const [pairingResponseInput, setPairingResponseInput] = useState('');
  const [pairingApprovedFingerprint, setPairingApprovedFingerprint] = useState('');
  const [pairingIssuedToken, setPairingIssuedToken] = useState('');
  const [pairingReciprocalStatus, setPairingReciprocalStatus] = useState<{complete:boolean;peers:{deviceId:string;status:string}[]} | null>(null);
  const [meshFingerprint, setMeshFingerprint] = useState('');
  const [meshConnectionResults, setMeshConnectionResults] = useState<Record<string, {ok: boolean; detail: string}>>({});
  const [relayTargetId, setRelayTargetId] = useState('');
  const [relayViaId, setRelayViaId] = useState('');

  const refresh = useCallback(async () => {
    const [nextInbox, nextOutbox, nextIdentity] = await Promise.all([
      listSyncInboxRecords(),
      readSyncOutboxSummary(),
      getOrCreateSyncIdentity(),
    ]);
    setInbox(nextInbox.filter((item) => item.status !== 'applied' && item.status !== 'rejected'));
    setOutbox(nextOutbox);
    setIdentity(nextIdentity);
    setWorkspaceInput(nextIdentity.workspaceId);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => () => {
    coordinatorRef.current?.destroy();
    coordinatorRef.current = null;
    meshBridgeRef.current = null;
  }, []);

  // Foreground-only polling: browsers may suspend timers when the PWA is backgrounded.
  useEffect(() => {
    if (!meshActive) return;
    const runRound = async () => {
      if (document.visibilityState !== 'visible' || meshRoundRunningRef.current || !meshBridgeRef.current) return;
      meshRoundRunningRef.current = true;
      try {
        const result = await meshBridgeRef.current.syncRound([peerOneId.trim(), peerTwoId.trim()]);
        const sentCount = Object.values(result.sent).reduce((sum, count) => sum + count, 0);
        const errorCount = Object.keys(result.errors).length;
        setNotice(`همگام‌سازی خودکار: ${result.received.applied} پیام دریافت؛ ${sentCount} عملیات ارسال؛ ${errorCount} خطا.`);
        await refresh();
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'همگام‌سازی خودکار ناموفق بود.');
      } finally { meshRoundRunningRef.current = false; }
    };
    const timer = window.setInterval(() => { void runRound(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [meshActive, peerOneId, peerTwoId, refresh]);
  const handleStart = async () => {
    if (meshBridgeRef.current) { setNotice('ابتدا مش مستقیم را متوقف کنید.'); return; }
    if (passphrase.trim().length < 12) {
      setNotice('عبارت مشترک باید حداقل ۱۲ نویسه داشته باشد.');
      return;
    }
    setBusy(true);
    try {
      const coordinator = await createHesabSyncCoordinator(passphrase, {
        onStatus: (nextStatus, peerId, detail) => {
          setStatus(nextStatus);
          setStatusDetail(detail || (peerId ? `دستگاه: ${peerId}` : ''));
        },
        onBatchReceived: async (summary, peerId) => {
          setNotice(`از دستگاه ${peerId}: ${summary.accepted} عملیات دریافت شد؛ ${summary.conflicts} تعارض برای بررسی.`);
          await refresh();
        },
        onReceiptReceived: async (summary, peerId) => {
          setNotice(`تأیید دریافت از ${peerId}: ${summary.completed} عملیات تکمیل شد.`);
          await refresh();
        },
        onError: (message) => setNotice(message),
      });
      coordinatorRef.current?.destroy();
      coordinatorRef.current = coordinator;
      coordinator.start();
      setPassphrase('');
      setNotice('سرویس ارتباط P2P راه‌اندازی شد. شناسه دستگاه را با همتای مورداعتماد مبادله کنید.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'راه‌اندازی همگام‌سازی ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = () => {
    try {
      if (!peerInput.trim()) throw new Error('شناسه دستگاه مقصد را وارد کنید.');
      coordinatorRef.current?.connect(peerInput.trim());
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'اتصال به دستگاه مقصد ناموفق بود.');
    }
  };

  const handleSend = async () => {
    if (!coordinatorRef.current || !peerInput.trim()) {
      setNotice('ابتدا سرویس را راه‌اندازی و شناسه دستگاه مقصد را وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      const count = await coordinatorRef.current.syncNow(peerInput.trim());
      setNotice(count ? `${count} عملیات رمزگذاری‌شده برای دستگاه مقصد ارسال شد؛ تکمیل انتقال پس از ACK ثبت می‌شود.` : 'عملیات معوقی برای ارسال به این دستگاه وجود ندارد.');
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'ارسال بسته همگام‌سازی ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckMeshConnections = async () => {
    if (!identity) { setNotice('شناسه دستگاه محلی هنوز آماده نیست.'); return; }
    setBusy(true);
    try {
      const signingIdentity = await getOrCreateMeshSigningIdentity(identity.deviceId);
      const transport = new MeshPeerTransport(identity.deviceId,
        {baseUrl: localMeshUrl.trim(), token: localMeshToken},
        {
          [peerOneId.trim()]: {baseUrl: peerOneUrl.trim(), token: peerOneToken},
          [peerTwoId.trim()]: {baseUrl: peerTwoUrl.trim(), token: peerTwoToken},
        },fetch,signingIdentity.signRequest);
      const results = await transport.checkConnections();
      setMeshConnectionResults(results);
      const online = Object.values(results).filter((item) => item.ok).length;
      setNotice(`آزمایش اتصال تمام شد: ${online} از ۳ سرور در دسترس هستند.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'آزمایش اتصال ناموفق بود.');
    } finally { setBusy(false); }
  };

  const handleStartMesh = async () => {
    if (coordinatorRef.current) { setNotice('ابتدا ارتباط WebRTC را قطع کنید.'); return; }
    if (!identity || passphrase.trim().length < 12) { setNotice('شناسه دستگاه و عبارت مشترک حداقل ۱۲ نویسه‌ای لازم است.'); return; }
    if (!peerOneId.trim() || !peerTwoId.trim() || peerOneId.trim() === peerTwoId.trim() ||
        peerOneId.trim() === identity.deviceId || peerTwoId.trim() === identity.deviceId) {
      setNotice('برای شبکه سه‌دستگاهی، دو شناسه همتای متفاوت و غیرمحلی وارد کنید.'); return;
    }
    setBusy(true);
    try {
      const signingIdentity = await getOrCreateMeshSigningIdentity(identity.deviceId);
      setMeshPublicKey(signingIdentity.publicKeySpki);
      setMeshFingerprint(await fingerprintMeshPublicKey(signingIdentity.publicKeySpki));
      if (Boolean(relayTargetId.trim()) !== Boolean(relayViaId.trim())) throw new Error('برای مسیر واسط، هم شناسه مقصد و هم شناسه دستگاه واسط را وارد کنید.');
      const relayRoutes = relayTargetId.trim() ? { [relayTargetId.trim()]: relayViaId.trim() } : {};
      const transport = new MeshPeerTransport(identity.deviceId,
        { baseUrl: localMeshUrl.trim(), token: localMeshToken },
        {
          [peerOneId.trim()]: { baseUrl: peerOneUrl.trim(), token: peerOneToken },
          [peerTwoId.trim()]: { baseUrl: peerTwoUrl.trim(), token: peerTwoToken },
        }, fetch, signingIdentity.signRequest, relayRoutes);
      meshBridgeRef.current = new MeshSyncBridge(transport, passphrase, identity.deviceId);
      setMeshActive(true);
      setPassphrase('');
      setNotice('حالت مش مستقیم آماده است. اجرای همگام‌سازی با دکمه «اجرای دور همگام‌سازی» انجام می‌شود.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'راه‌اندازی مش مستقیم ناموفق بود.'); }
    finally { setBusy(false); }
  };

  const handleCreatePairingInvitation = async () => {
    if (!identity || meshActive) { setNotice('برای ساخت دعوت‌نامه، هویت دستگاه آماده و مش متوقف باشد.'); return; }
    if (!localMeshUrl.trim() || localMeshToken.length < 32) { setNotice('برای ثبت چالش، آدرس سرور محلی و توکن اپراتور را ابتدا وارد کنید.'); return; }
    setBusy(true);
    try {
      const signingIdentity = await getOrCreateMeshSigningIdentity(identity.deviceId);
      const invitation = await createMeshPairingInvitation(identity.deviceId,signingIdentity.publicKeySpki);
      const registration = await fetch(localMeshUrl.trim().replace(/\/$/,'') + '/pairing/challenge',{
        method:'POST',headers:{Authorization:'Bearer ' + localMeshToken,'Content-Type':'application/json'},
        body:JSON.stringify(invitation),
      });
      if (!registration.ok) throw new Error('ثبت چالش روی سرور محلی ناموفق بود: HTTP ' + registration.status);
      setMeshPublicKey(signingIdentity.publicKeySpki);
      setMeshFingerprint(await fingerprintMeshPublicKey(signingIdentity.publicKeySpki));
      setPairingInvitation(JSON.stringify(invitation,null,2));
      setNotice('چالش ۱۵ دقیقه‌ای روی سرور ثبت شد. آن را به دستگاه مقابل بدهید و fingerprint را خارج از کانال مستقل تأیید کنید.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'ساخت یا ثبت دعوت‌نامه ناموفق بود.');
    } finally { setBusy(false); }
  };

  const handlePreparePairingResponse = async () => {
    if (!identity || meshActive || !pairingChallengeInput.trim()) { setNotice('چالش دستگاه دعوت‌کننده را وارد کنید و مش را متوقف نگه دارید.'); return; }
    setBusy(true);
    try {
      const invitation = await parseMeshPairingInvitation(pairingChallengeInput);
      const signingIdentity = await getOrCreateMeshSigningIdentity(identity.deviceId);
      const result = await createMeshPairingResponse(invitation,signingIdentity);
      setMeshPublicKey(signingIdentity.publicKeySpki);
      setMeshFingerprint(result.fingerprint);
      setPairingResponseOutput(JSON.stringify({body:result.rawBody,headers:result.signatureHeaders,fingerprint:result.fingerprint},null,2));
      setNotice('پاسخ امضاشده آماده شد. اثرانگشت را از کانال مستقل اعلام کنید و بسته را محرمانه به اپراتور دستگاه دعوت‌کننده برسانید.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'ساخت پاسخ Pairing ناموفق بود.'); }
    finally { setBusy(false); }
  };

  const handleAcceptPairingResponse = async () => {
    if (!localMeshUrl.trim() || localMeshToken.length < 32 || !pairingResponseInput.trim() || !pairingApprovedFingerprint.trim()) {
      setNotice('آدرس سرور، توکن اپراتور، پاسخ امضاشده و fingerprint تأییدشده لازم است.'); return;
    }
    setBusy(true);
    try {
      const packet = JSON.parse(pairingResponseInput) as {body?:string;headers?:Record<string,string>};
      if (typeof packet.body !== 'string' || !packet.headers || typeof packet.headers['X-Mesh-Signature'] !== 'string') {
        throw new Error('بسته پاسخ Pairing ساختار معتبر ندارد.');
      }
      const result = await fetch(localMeshUrl.trim().replace(/\/$/,'') + '/pairing/accept',{
        method:'POST',
        headers:{Authorization:'Bearer ' + localMeshToken,'Content-Type':'application/json',
          ...packet.headers,'X-Mesh-Approved-Fingerprint':pairingApprovedFingerprint.trim().toLowerCase()},
        body:packet.body,
      });
      const payload = await result.json() as {error?:string;paired?:boolean;issuedToken?:string;reciprocalPeerConfirmationPending?:boolean};
      if (!result.ok || !payload.paired) throw new Error(payload.error || 'پذیرش جفت‌سازی ناموفق بود.');
      if (!payload.issuedToken) throw new Error('سرور همتا را نصب کرد اما توکن صادرشده را برنگرداند؛ وضعیت را در سرور بررسی کنید.');
      setPairingIssuedToken(payload.issuedToken);
      setNotice('اعتبارنامه همتا نصب شد. توکن صادرشده توسط همین سرور را از کانال امن به دستگاه مقابل بدهید؛ سپس همان فرایند را در جهت معکوس اجرا کنید.');
      setPairingResponseInput('');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'پذیرش پاسخ Pairing ناموفق بود.'); }
    finally { setBusy(false); }
  };

  const handleRecoverPairingToken = async () => {
    if (!localMeshUrl.trim() || localMeshToken.length < 32 || !pairingResponseInput.trim() || !pairingApprovedFingerprint.trim()) {
      setNotice('برای بازیابی توکن، آدرس سرور، توکن اپراتور، بسته پاسخ و fingerprint تأییدشده لازم است.'); return;
    }
    setBusy(true);
    try {
      const packet = JSON.parse(pairingResponseInput) as {body?:string};
      if (typeof packet.body !== 'string') throw new Error('بسته پاسخ Pairing ساختار معتبر ندارد.');
      const response = JSON.parse(packet.body) as {invitationId?:string;responderDeviceId?:string};
      if (typeof response.invitationId !== 'string' || typeof response.responderDeviceId !== 'string') {
        throw new Error('شناسه دعوت‌نامه یا دستگاه در پاسخ Pairing موجود نیست.');
      }
      const result = await fetch(localMeshUrl.trim().replace(/\/$/, '') + '/pairing/recover', {
        method:'POST',
        headers:{Authorization:'Bearer ' + localMeshToken,'Content-Type':'application/json'},
        body:JSON.stringify({
          invitationId:response.invitationId,
          deviceId:response.responderDeviceId,
          fingerprint:pairingApprovedFingerprint.trim().toLowerCase(),
        }),
      });
      const payload = await result.json() as {error?:string;recovered?:boolean;issuedToken?:string};
      if (!result.ok || !payload.recovered || !payload.issuedToken) {
        throw new Error(payload.error || 'بازیابی توکن Pairing ناموفق بود.');
      }
      setPairingIssuedToken(payload.issuedToken);
      setNotice('توکن ثبت‌شده بازیابی شد. آن را فقط از کانال امن به دستگاه مقابل تحویل دهید.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'بازیابی توکن Pairing ناموفق بود.');
    } finally { setBusy(false); }
  };

  const handleCheckReciprocalPairing = async () => {
    if (!localMeshUrl.trim() || localMeshToken.length < 32) {
      setNotice('برای بررسی جفت‌سازی دوطرفه، آدرس سرور محلی و توکن اپراتور لازم است.'); return;
    }
    setBusy(true);
    try {
      const response = await fetch(localMeshUrl.trim().replace(/\/$/, '') + '/pairing/reciprocal-status', {
        headers:{Authorization:'Bearer ' + localMeshToken},
      });
      const payload = await response.json() as {error?:string;complete?:boolean;peers?:{deviceId:string;status:string}[]};
      if (!response.ok || typeof payload.complete !== 'boolean' || !Array.isArray(payload.peers)) {
        throw new Error(payload.error || 'بررسی جفت‌سازی دوطرفه ناموفق بود.');
      }
      setPairingReciprocalStatus({complete:payload.complete,peers:payload.peers});
      const pending = payload.peers.filter(peer => peer.status !== 'reciprocal').length;
      setNotice(payload.complete
        ? 'هر دو مسیر ارتباطی برای تمام همتاهای ثبت‌شده تأیید شد.'
        : `جفت‌سازی دوطرفه هنوز کامل نیست؛ ${pending} همتا نیازمند بررسی است.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'بررسی جفت‌سازی دوطرفه ناموفق بود.');
    } finally { setBusy(false); }
  };

  const handleRotateMeshKey = async () => {
    if (!identity || meshActive) { setNotice('برای چرخش کلید، ابتدا مش را متوقف کنید.'); return; }
    setBusy(true);
    try {
      const rotated = await rotateMeshSigningIdentity(identity.deviceId);
      setMeshPublicKey(rotated.publicKeySpki);
      setMeshFingerprint(await fingerprintMeshPublicKey(rotated.publicKeySpki));
      setNotice('کلید دستگاه تغییر کرد. کلید عمومی جدید را در MESH_PEER_PUBLIC_KEYS تمام همتاها جایگزین و کلید قبلی را لغو کنید.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'چرخش کلید دستگاه ناموفق بود.');
    } finally { setBusy(false); }
  };

  const handleMeshRound = async () => {
    if (!meshBridgeRef.current) { setNotice('ابتدا تنظیمات مش مستقیم را راه‌اندازی کنید.'); return; }
    if (meshRoundRunningRef.current) { setNotice('یک دور همگام‌سازی در حال اجراست.'); return; }
    meshRoundRunningRef.current = true;
    setBusy(true);
    try {
      const result = await meshBridgeRef.current.syncRound([peerOneId.trim(), peerTwoId.trim()]);
      const sentCount = Object.values(result.sent).reduce((sum, count) => sum + count, 0);
      const errors = Object.entries(result.errors).map(([peer, message]) => `${peer}: ${message}`).join(' | ');
      setNotice(`دریافت: ${result.received.applied} پیام؛ ارسال: ${sentCount} عملیات؛ خطاها: ${Object.keys(result.errors).length}${errors ? ' — ' + errors : ''}`);
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'اجرای دور مش ناموفق بود.'); }
    finally { meshRoundRunningRef.current = false; setBusy(false); }
  };

  const handleStopMesh = () => {
    meshBridgeRef.current = null;
    setMeshActive(false);
    setLocalMeshToken(''); setPeerOneToken(''); setPeerTwoToken('');
    setNotice('حالت مش مستقیم متوقف شد و توکن‌ها از حافظه رابط پاک شدند.');
  };
  const handleAdoptWorkspace = async () => {
    if (coordinatorRef.current) {
      setNotice('برای تغییر فضای کاری، ابتدا ارتباط همگام‌سازی را قطع کنید.');
      return;
    }
    if (!workspaceInput.trim()) {
      setNotice('شناسه فضای کاری معتبر وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      await adoptSyncWorkspaceIdentity(workspaceInput.trim());
      await refresh();
      setNotice('شناسه فضای کاری این دستگاه به‌روزرسانی شد. برای همگام‌سازی، هر دو دستگاه باید شناسه یکسان داشته باشند.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'تغییر شناسه فضای کاری ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async (operationId: string, choice?: SyncConflictChoice) => {
    setBusy(true);
    try {
      await resolveSyncInboxOperation(operationId, currentRole, choice);
      setNotice('عملیات دریافتی با موفقیت تعیین‌تکلیف شد.');
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'اعمال عملیات دریافتی ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-on-surface">همگام‌سازی چنددستگاهی</h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            انتقال رمزگذاری‌شده عملیات از طریق WebRTC؛ داده‌های حسابداری قبل از تأیید وارد دفتر اصلی نمی‌شوند.
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status === 'online' ? 'bg-emerald-100 text-emerald-800' : status === 'error' ? 'bg-red-100 text-red-800' : 'bg-surface-container text-on-surface-variant'}`}>
          {STATUS_LABELS[status]}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 space-y-3">
          <h2 className="font-semibold text-on-surface">هویت دستگاه و فضای کاری</h2>
          <label className="block text-xs text-on-surface-variant">شناسه دستگاه محلی</label>
          <div className="break-all rounded-lg bg-surface-container p-3 font-mono text-xs" dir="ltr">
            {identity?.deviceId || 'در حال ایجاد شناسه…'}
          </div>
          <label className="block text-xs text-on-surface-variant">شناسه مشترک فضای کاری</label>
          <input value={workspaceInput} onChange={(event) => setWorkspaceInput(event.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface p-3 text-xs font-mono" dir="ltr" />
          <button type="button" onClick={() => void handleAdoptWorkspace()} disabled={busy || Boolean(coordinatorRef.current)} className="rounded-lg border border-outline-variant px-3 py-2 text-sm hover:bg-surface-container disabled:opacity-50">
            ثبت شناسه فضای کاری
          </button>
          <p className="text-xs leading-5 text-on-surface-variant">
            شناسه فضای کاری و عبارت مشترک باید روی هر دو دستگاه یکسان باشند. شناسه دستگاه هر دستگاه مستقل است.
          </p>
        </div>

        <div className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 space-y-3">
          <h2 className="font-semibold text-on-surface">اتصال به دستگاه همتا</h2>
          <label className="block text-xs text-on-surface-variant">عبارت مشترک رمزگذاری (حداقل ۱۲ نویسه)</label>
          <input type="password" autoComplete="new-password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface p-3" dir="ltr" placeholder="عبارت مشترک را روی هر دو دستگاه وارد کنید" />
          <label className="block text-xs text-on-surface-variant">شناسه دستگاه مقصد</label>
          <input value={peerInput} onChange={(event) => setPeerInput(event.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface p-3 font-mono text-sm" dir="ltr" placeholder="شناسه دستگاه دیگر" />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void handleStart()} disabled={busy || Boolean(coordinatorRef.current) || meshActive} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">
              شروع سرویس
            </button>
            <button type="button" onClick={handleConnect} disabled={!coordinatorRef.current || busy} className="rounded-lg border border-outline-variant px-3 py-2 text-sm disabled:opacity-50">
              اتصال به همتا
            </button>
            <button type="button" onClick={() => void handleSend()} disabled={!coordinatorRef.current || busy} className="rounded-lg border border-outline-variant px-3 py-2 text-sm disabled:opacity-50">
              ارسال تغییرات
            </button>
            <button type="button" onClick={() => { coordinatorRef.current?.destroy(); coordinatorRef.current = null; setStatus('offline'); setPassphrase(''); setNotice('ارتباط P2P بسته شد.'); }} disabled={!coordinatorRef.current} className="rounded-lg border border-outline-variant px-3 py-2 text-sm disabled:opacity-50">
              قطع ارتباط
            </button>
          </div>
          {statusDetail && <p className="text-xs text-on-surface-variant">{statusDetail}</p>}
          <p className="text-xs leading-5 text-on-surface-variant">
            ارتباط اولیه به اینترنت برای سیگنالینگ PeerJS نیاز دارد؛ انتقال داده بین دو دستگاه پس از برقراری WebRTC به‌صورت مستقیم و رمزگذاری‌شده انجام می‌شود.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4 space-y-4">
        <div>
          <h2 className="font-semibold text-on-surface">شبکه مستقیم سه‌دستگاهی (سه سرور مستقل)</h2>
          <p className="mt-1 text-xs leading-5 text-on-surface-variant">توکن محلی فقط برای صندوق همین دستگاه است؛ توکن هر همتا باید در MESH_PEER_TOKENS سرور مقصد، مقابل شناسه همین دستگاه ثبت شده باشد. اطلاعات توکن فقط در حافظه همین صفحه نگهداری می‌شود و در تنظیمات ذخیره نمی‌شود. ارتباط نیازمند HTTPS و دسترسی شبکه‌ای مستقیم است. هنگام باز بودن و فعال بودن این صفحه، هر ۳۰ ثانیه یک دور همگام‌سازی اجرا می‌شود؛ مرورگر ممکن است در پس‌زمینه یا پس از قفل گوشی آن را متوقف کند.</p>
        </div>
        {meshPublicKey && <div className="space-y-2 rounded-xl border border-outline-variant p-3">
          <div className="text-sm font-semibold">کلید عمومی امضای این دستگاه (Ed25519)</div>
          <div className="break-all rounded-lg bg-surface-container p-2 font-mono text-[10px]" dir="ltr">{meshPublicKey}</div>
          <div className="text-xs font-semibold" dir="ltr">Fingerprint: {meshFingerprint}</div>
          <button type="button" onClick={()=>void handleCreatePairingInvitation()} disabled={busy || meshActive} className="rounded-lg border border-outline-variant px-3 py-2 text-xs disabled:opacity-50">ساخت دعوت‌نامه امن ۱۵ دقیقه‌ای</button>
          {pairingInvitation && <div className="space-y-2">
            <label className="block text-xs text-on-surface-variant">چالش Pairing عمومی — فاقد توکن دسترسی؛ fingerprint را از کانال مستقل تأیید کنید</label>
            <textarea readOnly value={pairingInvitation} rows={7} className="w-full rounded-lg border border-outline-variant bg-surface p-2 font-mono text-[10px]" dir="ltr" />
            <button type="button" onClick={()=>{void navigator.clipboard?.writeText(pairingInvitation).then(()=>setNotice('دعوت‌نامه کپی شد. آن را فقط از کانال امن منتقل کنید.')).catch(()=>setNotice('کپی خودکار در دسترس نیست؛ متن دعوت‌نامه را دستی کپی کنید.'));}} className="rounded-lg border border-outline-variant px-3 py-2 text-xs">کپی دعوت‌نامه</button>
          </div>}
          <div className="space-y-2 border-t border-outline-variant pt-3">
            <div className="text-sm font-semibold">پاسخ به دعوت‌نامه دستگاه دیگر</div>
            <textarea value={pairingChallengeInput} onChange={e=>setPairingChallengeInput(e.target.value)} rows={5} placeholder="متن دعوت‌نامه دستگاه مقابل را اینجا وارد کنید" className="w-full rounded-lg border border-outline-variant bg-surface p-2 font-mono text-[10px]" dir="ltr" />
            <button type="button" onClick={()=>void handlePreparePairingResponse()} disabled={busy || meshActive} className="rounded-lg border border-outline-variant px-3 py-2 text-xs disabled:opacity-50">ساخت پاسخ امضاشده</button>
            {pairingResponseOutput && <textarea readOnly value={pairingResponseOutput} rows={8} className="w-full rounded-lg border border-outline-variant bg-surface p-2 font-mono text-[10px]" dir="ltr" />}
          </div>
          <div className="space-y-2 border-t border-outline-variant pt-3">
            <div className="text-sm font-semibold">پذیرش پاسخ روی دستگاه دعوت‌کننده</div>
            <label className="block text-xs text-on-surface-variant">اثر انگشت کامل SHA-256 دستگاه مقابل — پس از تطبیق خارج از برنامه</label>
            <input value={pairingApprovedFingerprint} onChange={e=>setPairingApprovedFingerprint(e.target.value)} placeholder="64-character lowercase SHA-256" className="w-full rounded-lg border border-outline-variant bg-surface p-2 font-mono text-xs" dir="ltr" />
            <textarea value={pairingResponseInput} onChange={e=>setPairingResponseInput(e.target.value)} rows={7} placeholder="بسته پاسخ امضاشده را اینجا وارد کنید" className="w-full rounded-lg border border-outline-variant bg-surface p-2 font-mono text-[10px]" dir="ltr" />
            <button type="button" onClick={()=>void handleAcceptPairingResponse()} disabled={busy} className="rounded-lg border border-outline-variant px-3 py-2 text-xs disabled:opacity-50">تأیید اپراتور و نصب همتای مقابل</button>
            {pairingResponseInput.trim() && <button type="button" onClick={()=>void handleRecoverPairingToken()} disabled={busy} className="rounded-lg border border-outline-variant px-3 py-2 text-xs disabled:opacity-50">بازیابی توکن در صورت قطع پاسخ سرور</button>}
            {pairingIssuedToken && <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
              <div className="text-xs font-semibold text-amber-900">توکن صادرشده توسط این سرور — فقط یک‌بار به دستگاه مقابل تحویل دهید</div>
              <div className="break-all font-mono text-[10px] text-amber-950" dir="ltr">{pairingIssuedToken}</div>
              <button type="button" onClick={()=>{void navigator.clipboard?.writeText(pairingIssuedToken).then(()=>setNotice('توکن کپی شد؛ آن را فقط از کانال امن به دستگاه مقابل منتقل کنید.')).catch(()=>setNotice('کپی خودکار در دسترس نیست؛ توکن را دستی منتقل کنید.'));}} className="rounded-lg border border-amber-400 px-3 py-2 text-xs text-amber-900">کپی توکن تحویلی</button>
            </div>}
          </div>
          <button type="button" onClick={()=>void handleCheckReciprocalPairing()} disabled={busy} className="rounded-lg border border-outline-variant px-3 py-2 text-xs disabled:opacity-50">بررسی کامل بودن جفت‌سازی دوطرفه</button>
          {pairingReciprocalStatus && <div className="rounded-lg border border-outline-variant bg-surface-container-low p-3 text-xs space-y-1">
            <div className="font-semibold">{pairingReciprocalStatus.complete ? 'هر دو مسیر تأیید شده‌اند' : 'جفت‌سازی دوطرفه ناقص است'}</div>
            {pairingReciprocalStatus.peers.map(peer => <div key={peer.deviceId} className="flex justify-between gap-2" dir="ltr"><span>{peer.deviceId}</span><span>{peer.status}</span></div>)}
          </div>}
          <button type="button" onClick={()=>void handleRotateMeshKey()} disabled={busy || meshActive} className="rounded-lg border border-outline-variant px-3 py-2 text-xs disabled:opacity-50">چرخش کلید دستگاه</button>
          <p className="text-xs text-on-surface-variant">کلید عمومی را در MESH_PEER_PUBLIC_KEYS سرورهای مقصد ثبت کنید و fingerprint را از یک کانال مورداعتماد تطبیق دهید. پس از چرخش، کلید قبلی را در همه سرورها لغو کنید. کلید خصوصی فقط به‌صورت CryptoKey غیرقابل‌استخراج در IndexedDB همین دستگاه نگهداری می‌شود.</p>
        </div>}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="space-y-2 rounded-xl bg-surface-container-low p-3">
            <div className="text-sm font-semibold">این دستگاه</div>
            <input aria-label="آدرس سرور محلی" value={localMeshUrl} onChange={e=>setLocalMeshUrl(e.target.value)} placeholder="https://node-a.example:8443" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
            <input aria-label="توکن سرور محلی" type="password" value={localMeshToken} onChange={e=>setLocalMeshToken(e.target.value)} placeholder="توکن سرور محلی" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
          </div>
          <div className="space-y-2 rounded-xl bg-surface-container-low p-3">
            <div className="text-sm font-semibold">دستگاه دوم</div>
            <input aria-label="شناسه دستگاه دوم" value={peerOneId} onChange={e=>setPeerOneId(e.target.value)} placeholder="شناسه دستگاه B" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
            <input aria-label="آدرس سرور دستگاه دوم" value={peerOneUrl} onChange={e=>setPeerOneUrl(e.target.value)} placeholder="https://node-b.example:8443" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
            <input aria-label="توکن سرور دستگاه دوم" type="password" value={peerOneToken} onChange={e=>setPeerOneToken(e.target.value)} placeholder="توکن مجاز این دستگاه در سرور B" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
          </div>
          <div className="space-y-2 rounded-xl bg-surface-container-low p-3">
            <div className="text-sm font-semibold">دستگاه سوم</div>
            <input aria-label="شناسه دستگاه سوم" value={peerTwoId} onChange={e=>setPeerTwoId(e.target.value)} placeholder="شناسه دستگاه C" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
            <input aria-label="آدرس سرور دستگاه سوم" value={peerTwoUrl} onChange={e=>setPeerTwoUrl(e.target.value)} placeholder="https://node-c.example:8443" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
            <input aria-label="توکن سرور دستگاه سوم" type="password" value={peerTwoToken} onChange={e=>setPeerTwoToken(e.target.value)} placeholder="توکن مجاز این دستگاه در سرور C" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
          </div>
        </div>
        <div className="grid gap-3 rounded-xl border border-dashed border-outline-variant p-3 md:grid-cols-2">
          <div className="md:col-span-2 text-sm font-semibold">مسیر واسط اختیاری (برای عبور از یک دستگاه)</div>
          <input aria-label="شناسه مقصد از مسیر واسط" value={relayTargetId} onChange={e=>setRelayTargetId(e.target.value)} placeholder="شناسه مقصد نهایی؛ مثلاً C" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
          <input aria-label="شناسه دستگاه واسط" value={relayViaId} onChange={e=>setRelayViaId(e.target.value)} placeholder="شناسه دستگاه واسط؛ مثلاً B" className="w-full rounded-lg border border-outline-variant bg-surface p-2 text-xs" dir="ltr" />
          <p className="md:col-span-2 text-xs leading-5 text-on-surface-variant">مثال: روی A مقصد C و واسط B را تعیین کنید؛ روی C برای پاسخ ACK مقصد A و واسط B را تعیین کنید. روی B مسیر واسط تعریف نکنید؛ B باید endpoint مستقیم A و C را داشته باشد.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={()=>void handleCheckMeshConnections()} disabled={busy || meshActive} className="rounded-lg border border-outline-variant px-3 py-2 text-sm disabled:opacity-50">آزمایش اتصال سه دستگاه</button>
          <button type="button" onClick={()=>void handleStartMesh()} disabled={busy || meshActive} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">راه‌اندازی مش مستقیم</button>
          <button type="button" onClick={()=>void handleMeshRound()} disabled={busy || !meshActive} className="rounded-lg border border-outline-variant px-3 py-2 text-sm disabled:opacity-50">اجرای دور همگام‌سازی</button>
          <button type="button" onClick={handleStopMesh} disabled={!meshActive || busy} className="rounded-lg border border-outline-variant px-3 py-2 text-sm disabled:opacity-50">توقف مش مستقیم</button>
          {meshActive && <span className="self-center text-xs text-emerald-700">مش مستقیم فعال در این نشست</span>}
        </div>
        {Object.keys(meshConnectionResults).length > 0 && <div className="space-y-2 rounded-xl border border-outline-variant p-3">
          <div className="text-sm font-semibold">نتیجه آزمایش اتصال</div>
          {Object.entries(meshConnectionResults).map(([deviceId, result]) => <div key={deviceId} className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono" dir="ltr">{deviceId}</span>
            <span className={result.ok ? 'text-emerald-700' : 'text-red-700'}>{result.ok ? 'در دسترس' : 'ناموفق'} — {result.detail}</span>
          </div>)}
        </div>}
        <p className="text-xs leading-5 text-on-surface-variant">مسیریابی واسط فعلاً فقط یک دستگاه میانی برای شبکه سه‌دستگاهی پشتیبانی می‌کند. مسیر A به C از B و مسیر ACK برگشتی C به A از B عبور می‌کند؛ روی B مسیر واسط تعریف نکنید. اگر B یا یکی از دو لینک در دسترس نباشد، پیام در صندوق محلی/واسط برای تلاش مجدد باقی می‌ماند و ACK نهایی فقط از مقصد اصلی صادر می‌شود.</p>
      </div>
      {notice && <div role="status" className="rounded-xl border border-outline-variant bg-surface-container-low p-3 text-sm text-on-surface">{notice}</div>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['در انتظار ارسال', outbox.pending],
          ['نیازمند تلاش مجدد', outbox.retrying],
          ['تأییدشده', outbox.synced],
          ['تعارض Outbox', outbox.conflict],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-outline-variant bg-surface-container-lowest p-3">
            <div className="text-xs text-on-surface-variant">{label}</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-on-surface">{value}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold text-on-surface">صندوق ورودی همگام‌سازی</h2>
          <button type="button" onClick={() => void refresh()} disabled={busy} className="text-xs text-primary">به‌روزرسانی</button>
        </div>
        {inbox.length === 0 ? (
          <p className="text-sm text-on-surface-variant">عملیات دریافتی تعیین‌تکلیف‌نشده‌ای وجود ندارد.</p>
        ) : (
          <div className="space-y-3">
            {inbox.map((item) => (
              <div key={item.operationId} className="rounded-xl border border-outline-variant p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-on-surface">{item.entityType === 'supplier_payment' ? 'پرداخت تأمین‌کننده' : item.entityType === 'supplier_invoice' ? 'فاکتور تأمین‌کننده' : item.entityType === 'purchase_order' ? 'سفارش خرید' : item.entityType} · {item.entityId}</div>
                  <span className={`rounded-full px-2 py-1 text-xs ${item.status === 'conflict' ? 'bg-amber-100 text-amber-800' : 'bg-surface-container text-on-surface-variant'}`}>
                    {item.status === 'conflict' ? 'نیازمند تصمیم' : 'آماده اعمال'}
                  </span>
                </div>
                <div className="mt-1 text-xs text-on-surface-variant" dir="ltr">{item.operationId}</div>
                {item.causalRelation && <div className="mt-1 text-xs text-on-surface-variant">ترتیب تغییرات: {item.causalRelation === 'concurrent' ? 'هم‌زمان با تغییرات محلی' : item.causalRelation === 'remote_ahead' ? 'دستگاه همتا جلوتر است' : item.causalRelation === 'local_ahead' ? 'این دستگاه جلوتر است' : 'هم‌نسخه'}</div>}
                {item.conflictReason && <p className="mt-2 text-xs text-red-700">{item.conflictReason}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.status === 'conflict' ? (
                    <>
                      <button type="button" onClick={() => void handleResolve(item.operationId, 'keep_local')} disabled={busy} className="rounded-lg border border-outline-variant px-3 py-2 text-xs disabled:opacity-50">حفظ نسخه محلی</button>
                      <button type="button" onClick={() => void handleResolve(item.operationId, 'accept_remote')} disabled={busy} className="rounded-lg border border-outline-variant px-3 py-2 text-xs disabled:opacity-50">پذیرش نسخه همتا</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => void handleResolve(item.operationId)} disabled={busy} className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-on-primary disabled:opacity-50">اعمال عملیات دریافتی</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
