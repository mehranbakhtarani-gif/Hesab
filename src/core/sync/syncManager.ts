import { createHlc, generateUuidV4, receiveHlc, tickHlc } from './hlc';
import {
  buildSyncBackupFile,
  downloadBackupFileFallback,
  mergeBackupIntoLocalState,
  parseSyncBackupJson,
  pickLocalBackupDirectory,
  supportsFileSystemAccess,
  writeBackupToDirectoryHandle,
} from './localFolderMode';
import {
  applyOperationToRecord,
  createSoftDeleteOperation,
  createUpsertOperation,
  makeRecordCompositeKey,
  mergeIncomingOperationsIntoRecords,
  mergeOperationLogs,
} from './mergeEngine';
import { P2pOfflineSession } from './p2pWebRtcMode';
import {
  deleteSupabaseBackup,
  fetchSupabaseBackupPayload,
  listSupabaseBackups,
  MAX_SUPABASE_BACKUPS,
  saveSupabaseBackup,
  type SaveSupabaseBackupResult,
  type SupabaseBackupMeta,
} from './supabaseBackup';
import {
  getSupabaseEnvDefaults,
  isSupabaseConfigured,
  runSupabaseSyncRound,
} from './supabaseMode';
import {
  getAllSyncOperations,
  getAllSyncRecords,
  getSyncMeta,
  getSyncRecord,
  loadSyncBootstrapDefaults,
  markOperationsSyncedWithPeer,
  putSyncOperations,
  putSyncRecords,
  setSyncMeta,
} from './syncDb';
import type {
  BackupImportSummary,
  HlcTimestamp,
  LocalBackupConfig,
  P2pSessionPhase,
  P2pSyncResult,
  SupabaseSyncConfig,
  SyncBadgeStatus,
  SyncCollectionName,
  SyncDeviceId,
  SyncManagerSnapshot,
  SyncModeToggles,
  SyncOperation,
  SyncRecord,
} from './types';

type Listener = (snapshot: SyncManagerSnapshot) => void;

const DEVICE_STORAGE_MIRROR_KEY = 'bh_sync_device_id_v1';

class UnifiedSyncManager {
  private listeners = new Set<Listener>();
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private deviceId: SyncDeviceId | null = null;
  private hlc: HlcTimestamp | null = null;
  private modes: SyncModeToggles = {
    localFolderEnabled: true,
    supabaseEnabled: false,
    p2pEnabled: true,
  };
  private localBackupConfig: LocalBackupConfig = {
    folderName: null,
    intervalMinutes: 60,
    autoBackupEnabled: false,
  };
  private localBackupLastAt: string | null = null;
  private localBackupLastMessage: string | null = null;
  private localBackupStatus: SyncBadgeStatus = 'idle';
  private folderHandle: FileSystemDirectoryHandle | null = null;
  private autoBackupTimer: number | null = null;

  private supabaseConfig: SupabaseSyncConfig = {
    url: '',
    anonKey: '',
    tableName: 'billion_hesab_sync_ops',
    autoSync: true,
  };
  private supabaseLastSyncedAt: string | null = null;
  private supabaseLastError: string | null = null;
  private supabaseStatus: SyncBadgeStatus = 'offline';
  private supabaseRetryCount = 0;

  private p2pStatus: SyncBadgeStatus = 'idle';
  private p2pPhase: P2pSessionPhase = 'idle';
  private p2pLastSyncedAt: string | null = null;
  private p2pLastPeerDeviceId: SyncDeviceId | null = null;
  private p2pLastResult: P2pSyncResult | null = null;
  private p2pLastError: string | null = null;
  private activeP2pSession: P2pOfflineSession | null = null;

  private totalRecords = 0;
  private totalOperations = 0;
  private pendingSupabaseOps = 0;
  private isNavigatorOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private networkListenersBound = false;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  getSnapshot(): SyncManagerSnapshot {
    const configured = isSupabaseConfigured(this.supabaseConfig);
    let effectiveSupaStatus = this.supabaseStatus;
    if (this.supabaseStatus !== 'syncing') {
      if (!this.isNavigatorOnline) effectiveSupaStatus = 'offline';
      else if (this.supabaseLastError) effectiveSupaStatus = 'error';
      else if (configured && this.modes.supabaseEnabled) effectiveSupaStatus = 'online';
      else effectiveSupaStatus = 'offline';
    }

    return {
      initialized: this.initialized,
      deviceId: this.deviceId,
      deviceSelected: Boolean(this.deviceId),
      hlc: this.hlc,
      totalRecords: this.totalRecords,
      totalOperations: this.totalOperations,
      pendingSupabaseOps: this.pendingSupabaseOps,
      modes: { ...this.modes },
      isNavigatorOnline: this.isNavigatorOnline,
      localBackup: {
        status: this.localBackupStatus,
        supportsDirectoryPicker: supportsFileSystemAccess(),
        folderName: this.localBackupConfig.folderName,
        autoBackupEnabled: this.localBackupConfig.autoBackupEnabled,
        intervalMinutes: this.localBackupConfig.intervalMinutes,
        lastBackupAt: this.localBackupLastAt,
        lastMessage: this.localBackupLastMessage,
      },
      supabase: {
        status: effectiveSupaStatus,
        configured,
        url: this.supabaseConfig.url,
        tableName: this.supabaseConfig.tableName,
        autoSync: this.supabaseConfig.autoSync,
        lastSyncedAt: this.supabaseLastSyncedAt,
        lastError: this.supabaseLastError,
        retryCount: this.supabaseRetryCount,
      },
      p2p: {
        status: this.p2pStatus,
        phase: this.p2pPhase,
        lastSyncedAt: this.p2pLastSyncedAt,
        lastPeerDeviceId: this.p2pLastPeerDeviceId,
        lastResult: this.p2pLastResult,
        lastError: this.p2pLastError,
      },
    };
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const boot = await loadSyncBootstrapDefaults();
      const envDefaults = getSupabaseEnvDefaults();

      // Recover mirrored deviceId if IndexedDB was cleared
      let resolvedDevice = boot.deviceId;
      if (!resolvedDevice && typeof window !== 'undefined') {
        try {
          const cached = window.localStorage.getItem(DEVICE_STORAGE_MIRROR_KEY);
          if (cached === 'shop-laptop' || cached === 'ehsan-mobile' || cached === 'mehran-mobile') {
            resolvedDevice = cached;
            await setSyncMeta('deviceId', cached);
          }
        } catch {
          // ignore
        }
      }

      this.deviceId = resolvedDevice;
      this.hlc = boot.hlc ?? (resolvedDevice ? createHlc(resolvedDevice) : null);
      this.modes = boot.modes;
      this.localBackupConfig = boot.localBackupConfig;
      this.localBackupLastAt = boot.localBackupLastAt;
      this.supabaseConfig = {
        ...boot.supabaseConfig,
        url: boot.supabaseConfig.url || envDefaults.url,
        anonKey: boot.supabaseConfig.anonKey || envDefaults.anonKey,
      };
      this.supabaseLastSyncedAt = boot.supabaseLastSyncedAt;
      this.p2pLastSyncedAt = boot.p2pLastSyncedAt;
      this.p2pLastPeerDeviceId = boot.p2pLastPeerDeviceId;

      const handle = await getSyncMeta('folderHandle');
      this.folderHandle = handle ?? null;

      await this.refreshCounts();
      this.bindNetworkListeners();
      this.configureAutoBackupTimer();
      this.initialized = true;
      this.emit();
    })();

    return this.initPromise;
  }

  private bindNetworkListeners(): void {
    if (this.networkListenersBound || typeof window === 'undefined') return;
    this.networkListenersBound = true;
    window.addEventListener('online', () => {
      this.isNavigatorOnline = true;
      this.supabaseRetryCount = 0;
      this.emit();
      if (this.modes.supabaseEnabled && this.supabaseConfig.autoSync && isSupabaseConfigured(this.supabaseConfig)) {
        void this.syncWithSupabase();
      }
    });
    window.addEventListener('offline', () => {
      this.isNavigatorOnline = false;
      this.emit();
    });
  }

  private async refreshCounts(): Promise<void> {
    const [records, ops] = await Promise.all([getAllSyncRecords(), getAllSyncOperations()]);
    this.totalRecords = records.length;
    this.totalOperations = ops.length;
    this.pendingSupabaseOps = ops.filter((o) => !o.syncedToSupabase).length;
  }

  async selectDevice(deviceId: SyncDeviceId): Promise<void> {
    this.deviceId = deviceId;
    this.hlc = tickHlc(this.hlc, deviceId);
    await setSyncMeta('deviceId', deviceId);
    await setSyncMeta('hlc', this.hlc);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(DEVICE_STORAGE_MIRROR_KEY, deviceId);
      } catch {
        // ignore
      }
    }
    this.emit();
  }

  async setModeEnabled(mode: keyof SyncModeToggles, enabled: boolean): Promise<void> {
    this.modes = { ...this.modes, [mode]: enabled };
    await setSyncMeta('modes', this.modes);
    if (mode === 'localFolderEnabled') {
      this.configureAutoBackupTimer();
    }
    this.emit();
  }

  private requireDeviceId(): SyncDeviceId {
    if (!this.deviceId) {
      throw new Error('ابتدا نام این دستگاه (لپ‌تاپ مغازه، موبایل احسان یا موبایل مهران) را انتخاب کنید.');
    }
    return this.deviceId;
  }

  /**
   * Local-First write API: writes record with UUID v4, deviceId, HLC, version, deleted=false
   * into IndexedDB AND appends an operation to the Outbox log.
   */
  async upsertRecord<T extends Record<string, unknown>>(
    collection: SyncCollectionName,
    payload: T,
    existingId?: string
  ): Promise<{ record: SyncRecord<T>; operation: SyncOperation<T> }> {
    await this.init();
    const deviceId = this.requireDeviceId();
    const id = existingId || (typeof payload.id === 'string' && payload.id ? payload.id : generateUuidV4());
    const existing = await getSyncRecord(collection, id);
    const nextHlc = tickHlc(this.hlc, deviceId);
    this.hlc = nextHlc;
    const nextVersion = existing ? existing.version + 1 : 1;

    const op = createUpsertOperation<T>({
      collection,
      recordId: id,
      deviceId,
      hlc: nextHlc,
      version: nextVersion,
      patch: payload,
    });
    const merged = applyOperationToRecord(existing as SyncRecord<T> | undefined, op);

    await Promise.all([
      putSyncRecords([merged.record]),
      putSyncOperations([op]),
      setSyncMeta('hlc', nextHlc),
    ]);
    await this.refreshCounts();
    this.emit();
    return { record: merged.record, operation: op };
  }

  /**
   * Soft-delete ONLY (never hard-delete) so tombstones replicate deterministically across all 3 devices.
   */
  async softDeleteRecord(collection: SyncCollectionName, recordId: string): Promise<SyncOperation> {
    await this.init();
    const deviceId = this.requireDeviceId();
    const existing = await getSyncRecord(collection, recordId);
    const nextHlc = tickHlc(this.hlc, deviceId);
    this.hlc = nextHlc;
    const nextVersion = existing ? existing.version + 1 : 1;

    const op = createSoftDeleteOperation({
      collection,
      recordId,
      deviceId,
      hlc: nextHlc,
      version: nextVersion,
    });
    const merged = applyOperationToRecord(existing, op);

    await Promise.all([
      putSyncRecords([merged.record]),
      putSyncOperations([op]),
      setSyncMeta('hlc', nextHlc),
    ]);
    await this.refreshCounts();
    this.emit();
    return op;
  }

  /**
   * Mirrors an existing accounting workspace snapshot into the conflict-free HLC local store
   * without altering or duplicating unchanged records.
   */
  async captureWorkspaceSnapshotIntoOutbox(
    collections: Partial<Record<SyncCollectionName, Array<Record<string, unknown>>>>
  ): Promise<number> {
    await this.init();
    const deviceId = this.deviceId;
    if (!deviceId) return 0;

    const existingRecords = await getAllSyncRecords();
    const existingByKey = new Map(
      existingRecords.map((r) => [makeRecordCompositeKey(r.collection, r.id), r])
    );

    const newOps: SyncOperation[] = [];
    const updatedRecords: SyncRecord[] = [];
    let currentHlc = this.hlc;

    for (const [colName, items] of Object.entries(collections)) {
      if (!Array.isArray(items)) continue;
      const collection = colName as SyncCollectionName;
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const rawId =
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : typeof item.code === 'string' && item.code.trim()
              ? item.code.trim()
              : generateUuidV4();
        const key = makeRecordCompositeKey(collection, rawId);
        const existing = existingByKey.get(key);
        const serializedIncoming = JSON.stringify(item);
        const serializedExisting = existing ? JSON.stringify(existing.payload) : null;
        if (existing && !existing.deleted && serializedExisting === serializedIncoming) {
          continue;
        }
        currentHlc = tickHlc(currentHlc, deviceId);
        const op = createUpsertOperation({
          collection,
          recordId: rawId,
          deviceId,
          hlc: currentHlc,
          version: existing ? existing.version + 1 : 1,
          patch: item,
        });
        const merged = applyOperationToRecord(existing, op);
        newOps.push(op);
        updatedRecords.push(merged.record);
        existingByKey.set(key, merged.record);
      }
    }

    if (newOps.length > 0 && currentHlc) {
      this.hlc = currentHlc;
      await Promise.all([
        putSyncRecords(updatedRecords),
        putSyncOperations(newOps),
        setSyncMeta('hlc', currentHlc),
      ]);
      await this.refreshCounts();
      this.emit();
    }
    return newOps.length;
  }

  // ==================== MODE A: Local Folder Backup & Restore ====================

  async selectLocalBackupFolder(): Promise<{ name: string } | null> {
    await this.init();
    const picked = await pickLocalBackupDirectory();
    if (!picked) return null;
    this.folderHandle = picked.handle;
    this.localBackupConfig = { ...this.localBackupConfig, folderName: picked.name };
    await setSyncMeta('localBackupConfig', this.localBackupConfig);
    await setSyncMeta('folderHandle', picked.handle);
    this.localBackupLastMessage = `پوشه «${picked.name}» برای پشتیبان محلی انتخاب شد.`;
    this.emit();
    return { name: picked.name };
  }

  async updateLocalBackupSchedule(autoBackupEnabled: boolean, intervalMinutes: number): Promise<void> {
    await this.init();
    this.localBackupConfig = {
      ...this.localBackupConfig,
      autoBackupEnabled,
      intervalMinutes: Math.max(5, intervalMinutes),
    };
    await setSyncMeta('localBackupConfig', this.localBackupConfig);
    this.configureAutoBackupTimer();
    this.emit();
  }

  private configureAutoBackupTimer(): void {
    if (typeof window === 'undefined') return;
    if (this.autoBackupTimer !== null) {
      window.clearInterval(this.autoBackupTimer);
      this.autoBackupTimer = null;
    }
    if (this.modes.localFolderEnabled && this.localBackupConfig.autoBackupEnabled && this.deviceId) {
      const ms = Math.max(5, this.localBackupConfig.intervalMinutes) * 60 * 1000;
      this.autoBackupTimer = window.setInterval(() => {
        if (this.folderHandle) {
          void this.runLocalBackup({ silentDownloadFallback: false });
        }
      }, ms);
    }
  }

  async runLocalBackup(options?: { silentDownloadFallback?: boolean }): Promise<{
    filename: string;
    method: 'folder' | 'download';
  }> {
    await this.init();
    const deviceId = this.requireDeviceId();
    this.localBackupStatus = 'syncing';
    this.emit();

    try {
      const [records, operations] = await Promise.all([getAllSyncRecords(), getAllSyncOperations()]);
      const hlc = this.hlc ?? createHlc(deviceId);
      const backup = buildSyncBackupFile({
        sourceDeviceId: deviceId,
        hlc,
        records,
        operations,
      });

      let result: { filename: string; method: 'folder' | 'download' };
      if (this.folderHandle && supportsFileSystemAccess()) {
        try {
          result = await writeBackupToDirectoryHandle(this.folderHandle, backup);
        } catch {
          if (options?.silentDownloadFallback === false) {
            throw new Error('دسترسی نوشتن به پوشه محلی منقضی شده است. دوباره پوشه را انتخاب کنید.');
          }
          result = downloadBackupFileFallback(backup);
        }
      } else {
        result = downloadBackupFileFallback(backup);
      }

      const nowIso = new Date().toISOString();
      this.localBackupLastAt = nowIso;
      this.localBackupStatus = 'online';
      this.localBackupLastMessage =
        result.method === 'folder'
          ? `فایل پشتیبان «${result.filename}» در پوشه محلی ذخیره شد.`
          : `فایل پشتیبان «${result.filename}» دانلود شد.`;
      await setSyncMeta('localBackupLastAt', nowIso);
      this.emit();
      return result;
    } catch (err) {
      this.localBackupStatus = 'error';
      this.localBackupLastMessage = err instanceof Error ? err.message : 'خطا در تهیه پشتیبان محلی';
      this.emit();
      throw err;
    }
  }

  async importLocalBackupJson(rawText: string): Promise<BackupImportSummary> {
    await this.init();
    const deviceId = this.requireDeviceId();
    this.localBackupStatus = 'syncing';
    this.emit();
    try {
      const backup = parseSyncBackupJson(rawText);
      const [localRecords, localOps] = await Promise.all([getAllSyncRecords(), getAllSyncOperations()]);
      const merged = mergeBackupIntoLocalState({ backup, localRecords, localOps });

      const nextHlc = receiveHlc(this.hlc, backup.hlc, deviceId);
      this.hlc = nextHlc;
      await Promise.all([
        putSyncOperations(merged.mergedOps),
        putSyncRecords(merged.nextRecords),
        setSyncMeta('hlc', nextHlc),
      ]);
      await this.refreshCounts();
      this.localBackupStatus = 'online';
      this.localBackupLastMessage = `ادغام بدون تعارض انجام شد: ${merged.summary.addedOperations} عملیات جدید، ${merged.summary.newerLocalKept} رکورد جدیدتر محلی حفظ شد.`;
      this.emit();
      return merged.summary;
    } catch (err) {
      this.localBackupStatus = 'error';
      this.localBackupLastMessage = err instanceof Error ? err.message : 'خطا در بازیابی پشتیبان';
      this.emit();
      throw err;
    }
  }

  // ==================== MODE B: Supabase Cloud Sync ====================

  async updateSupabaseConfig(patch: Partial<SupabaseSyncConfig>): Promise<void> {
    await this.init();
    this.supabaseConfig = {
      ...this.supabaseConfig,
      ...patch,
      url: (patch.url ?? this.supabaseConfig.url).trim(),
      anonKey: (patch.anonKey ?? this.supabaseConfig.anonKey).trim(),
    };
    this.supabaseLastError = null;
    if (isSupabaseConfigured(this.supabaseConfig) && !this.modes.supabaseEnabled) {
      this.modes = { ...this.modes, supabaseEnabled: true };
      await setSyncMeta('modes', this.modes);
    }
    await setSyncMeta('supabaseConfig', this.supabaseConfig);
    this.emit();
  }

  setSupabaseConnectionStatus(ok: boolean, errorMsg?: string | null): void {
    if (ok) {
      this.supabaseStatus = 'online';
      this.supabaseLastError = null;
      this.supabaseRetryCount = 0;
    } else {
      this.supabaseStatus = 'error';
      this.supabaseLastError = errorMsg ?? 'خطا در برقراری ارتباط با Supabase';
    }
    this.emit();
  }

  async syncWithSupabase(): Promise<{
    pulled: number;
    pushed: number;
    conflictsResolved: number;
  }> {
    await this.init();
    const deviceId = this.requireDeviceId();
    if (!this.modes.supabaseEnabled) {
      throw new Error('حالت همگام‌سازی ابری Supabase غیرفعال است.');
    }
    if (!this.isNavigatorOnline) {
      this.supabaseLastError = 'اینترنت قطع است — عملیات محلی در صف Outbox محفوظ ماند.';
      this.supabaseStatus = 'offline';
      this.emit();
      throw new Error(this.supabaseLastError);
    }

    this.supabaseStatus = 'syncing';
    this.supabaseLastError = null;
    this.emit();

    try {
      const [localOps, localRecords] = await Promise.all([getAllSyncOperations(), getAllSyncRecords()]);
      const res = await runSupabaseSyncRound({
        config: this.supabaseConfig,
        lastSyncedAt: this.supabaseLastSyncedAt,
        localOps,
        localRecords,
      });

      let nextHlc = this.hlc;
      for (const op of res.mergedOps) {
        if (!nextHlc || op.updatedAt > `${String(nextHlc.physical).padStart(15, '0')}-${String(nextHlc.counter).padStart(6, '0')}-${nextHlc.deviceId}`) {
          nextHlc = receiveHlc(nextHlc, op.hlc, deviceId);
        }
      }
      this.hlc = nextHlc;
      this.supabaseLastSyncedAt = res.nextCursor;
      this.supabaseRetryCount = 0;
      this.supabaseStatus = 'online';

      await Promise.all([
        putSyncOperations(res.mergedOps),
        putSyncRecords(res.nextRecords),
        ...(nextHlc ? [setSyncMeta('hlc', nextHlc)] : []),
        setSyncMeta('supabaseLastSyncedAt', res.nextCursor),
      ]);
      await this.refreshCounts();
      this.emit();
      return {
        pulled: res.pulledOpsCount,
        pushed: res.pushedOpsCount,
        conflictsResolved: res.conflictsResolved,
      };
    } catch (err) {
      this.supabaseRetryCount += 1;
      this.supabaseStatus = 'error';
      this.supabaseLastError = err instanceof Error ? err.message : 'خطا در همگام‌سازی با Supabase';
      this.emit();
      throw err;
    }
  }

  private requireSupabaseReady(): SupabaseSyncConfig {
    if (!this.isNavigatorOnline) {
      throw new Error('اینترنت قطع است — برای بکاپ ابری ابتدا آنلاین شوید.');
    }
    if (!isSupabaseConfigured(this.supabaseConfig)) {
      throw new Error('ابتدا آدرس Project URL و کلید عمومی Supabase را ذخیره کنید.');
    }
    return this.supabaseConfig;
  }

  async listCloudBackups(): Promise<SupabaseBackupMeta[]> {
    await this.init();
    const config = this.requireSupabaseReady();
    return listSupabaseBackups({ config });
  }

  async saveCloudBackup(label?: string): Promise<SaveSupabaseBackupResult> {
    await this.init();
    const deviceId = this.requireDeviceId();
    const config = this.requireSupabaseReady();
    const [records, operations] = await Promise.all([getAllSyncRecords(), getAllSyncOperations()]);
    const hlc = this.hlc ?? createHlc(deviceId);
    const backup = buildSyncBackupFile({
      sourceDeviceId: deviceId,
      hlc,
      records,
      operations,
    });
    return saveSupabaseBackup({
      config,
      backup,
      label,
      maxKeep: MAX_SUPABASE_BACKUPS,
    });
  }

  async restoreCloudBackup(id: string): Promise<BackupImportSummary> {
    await this.init();
    const config = this.requireSupabaseReady();
    const backup = await fetchSupabaseBackupPayload({ config, id });
    return this.importLocalBackupJson(JSON.stringify(backup));
  }

  async deleteCloudBackup(id: string): Promise<void> {
    await this.init();
    const config = this.requireSupabaseReady();
    await deleteSupabaseBackup({ config, id });
  }

  // ==================== MODE C: Serverless WebRTC P2P Local Sync ====================

  private ensureP2pSession(): P2pOfflineSession {
    const deviceId = this.requireDeviceId();
    this.activeP2pSession?.close();
    this.p2pLastError = null;

    const session = new P2pOfflineSession(deviceId, {
      onPhaseChange: (phase) => {
        this.p2pPhase = phase;
        this.p2pStatus =
          phase === 'connecting' || phase === 'syncing'
            ? 'syncing'
            : phase === 'completed'
              ? 'online'
              : phase === 'error'
                ? 'error'
                : 'idle';
        this.emit();
      },
      getLocalOpsForPeer: async (peerDeviceId) => {
        const allOps = await getAllSyncOperations();
        return allOps.filter((op) => !(op.syncedPeers ?? []).includes(peerDeviceId));
      },
      onIncomingPeerOps: async (peerDeviceId, incomingOps) => {
        const [localOps, localRecords] = await Promise.all([getAllSyncOperations(), getAllSyncRecords()]);
        const logMerge = mergeOperationLogs(localOps, incomingOps);
        const recMerge = mergeIncomingOperationsIntoRecords(localRecords, incomingOps);

        let nextHlc = this.hlc;
        for (const op of incomingOps) {
          nextHlc = receiveHlc(nextHlc, op.hlc, deviceId);
        }
        this.hlc = nextHlc;

        await Promise.all([
          putSyncOperations(logMerge.mergedOps),
          putSyncRecords(recMerge.nextRecords),
          ...(nextHlc ? [setSyncMeta('hlc', nextHlc)] : []),
        ]);
        await markOperationsSyncedWithPeer(
          incomingOps.map((o) => o.opId),
          peerDeviceId
        );
        await this.refreshCounts();
        this.emit();

        return {
          addedOpsCount: logMerge.addedOps.length,
          duplicatesSkipped: logMerge.duplicatesSkipped,
          recordsUpdated: recMerge.recordsUpdated,
          conflictsResolved: recMerge.conflictsResolved,
        };
      },
      onComplete: async (result) => {
        this.p2pLastSyncedAt = result.completedAtIso;
        this.p2pLastPeerDeviceId = result.remoteDeviceId;
        this.p2pLastResult = result;
        this.p2pPhase = 'completed';
        this.p2pStatus = 'online';
        await setSyncMeta('p2pLastSyncedAt', result.completedAtIso);
        await setSyncMeta('p2pLastPeerDeviceId', result.remoteDeviceId);
        this.emit();
      },
      onError: (msg) => {
        this.p2pLastError = msg;
        this.p2pPhase = 'error';
        this.p2pStatus = 'error';
        this.emit();
      },
    });
    this.activeP2pSession = session;
    return session;
  }

  async createP2pOfferCode(): Promise<string> {
    await this.init();
    const session = this.ensureP2pSession();
    return session.createOfferCode();
  }

  async acceptP2pOfferAndCreateAnswer(offerCode: string): Promise<string> {
    await this.init();
    const session = this.ensureP2pSession();
    return session.acceptOfferAndCreateAnswerCode(offerCode);
  }

  async acceptP2pAnswerCode(answerCode: string): Promise<void> {
    await this.init();
    if (!this.activeP2pSession) {
      throw new Error('ابتدا کد پیشنهاد اتصال را تولید کنید.');
    }
    await this.activeP2pSession.acceptAnswerCode(answerCode);
  }

  closeP2pSession(): void {
    this.activeP2pSession?.close();
    this.activeP2pSession = null;
    this.p2pPhase = 'idle';
    this.p2pStatus = this.p2pLastSyncedAt ? 'online' : 'idle';
    this.emit();
  }
}

export const syncManager = new UnifiedSyncManager();
