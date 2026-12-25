export interface WorkspaceFolderStatus {
  supported: boolean;
  connected: boolean;
  permission: PermissionState | 'unknown';
  folderName?: string;
  lastWriteAt?: string;
}

type WorkspaceFileHandle = {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(data: string): Promise<void>;
    close(): Promise<void>;
    abort?: () => Promise<void>;
  }>;
};

type WorkspaceDirectoryHandle = {
  name: string;
  queryPermission(options?: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(options?: { mode: 'readwrite' }): Promise<PermissionState>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<WorkspaceFileHandle>;
  removeEntry(name: string): Promise<void>;
  values(): AsyncIterableIterator<WorkspaceFileHandle | WorkspaceDirectoryHandle>;
};

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: { mode?: 'readwrite' }) => Promise<WorkspaceDirectoryHandle>;
};

const DATABASE_NAME = 'hesab-workspace-folder-v1';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'workspace-root';
const LAST_CONTENT_KEY = 'last-snapshot-content';
const SNAPSHOT_FILE = 'hesab-workspace.json';
const MAX_SNAPSHOT_BYTES = 128 * 1024 * 1024;
let lastWrittenDigest = '';
let writeQueue: Promise<void> = Promise.resolve();

function openHandleDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('بازکردن مخزن مجوز پوشه ناموفق بود.'));
  });
}

async function storeDirectoryHandle(handle: WorkspaceDirectoryHandle): Promise<void> {
  const db = await openHandleDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('ذخیره مجوز پوشه ناموفق بود.'));
      tx.onabort = () => reject(tx.error ?? new Error('ذخیره مجوز پوشه لغو شد.'));
    });
  } finally {
    db.close();
  }
}

function contentFingerprint(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619);
  return raw.length.toString(36) + '-' + (hash >>> 0).toString(16).padStart(8, '0');
}

async function storeLastWrittenDigest(digest: string): Promise<void> {
  const db = await openHandleDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(digest, LAST_CONTENT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('ثبت اثرانگشت فایل پوشه ناموفق بود.'));
    });
  } finally { db.close(); }
}

async function loadLastWrittenDigest(): Promise<string | null> {
  const db = await openHandleDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(LAST_CONTENT_KEY);
      request.onsuccess = () => resolve(typeof request.result === 'string' ? request.result : null);
      request.onerror = () => reject(request.error ?? new Error('خواندن اثرانگشت فایل پوشه ناموفق بود.'));
    });
  } finally { db.close(); }
}

async function loadDirectoryHandle(): Promise<WorkspaceDirectoryHandle | null> {
  const db = await openHandleDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(HANDLE_KEY);
      request.onsuccess = () => resolve((request.result as WorkspaceDirectoryHandle | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('خواندن مجوز پوشه ناموفق بود.'));
    });
  } finally {
    db.close();
  }
}

async function readSnapshotText(handle: WorkspaceDirectoryHandle): Promise<string | null> {
  try {
    const file = await handle.getFileHandle(SNAPSHOT_FILE);
    const blob = await file.getFile();
    if (blob.size > MAX_SNAPSHOT_BYTES) throw new Error('فایل فضای کاری بیش از حد بزرگ است.');
    return await blob.text();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return null;
    throw error;
  }
}

export function parseWorkspaceFolderSnapshot(raw: string): unknown {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_SNAPSHOT_BYTES) {
    throw new Error('فایل فضای کاری خالی یا بیش از حد بزرگ است.');
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('ساختار فایل فضای کاری معتبر نیست.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      (value as Record<string, unknown>).version !== 5 ||
      typeof (value as Record<string, unknown>).exportedAt !== 'string') {
    throw new Error('نسخه یا ساختار فایل فضای کاری پشتیبانی نمی‌شود.');
  }
  return value;
}

export async function chooseWorkspaceFolder(): Promise<WorkspaceFolderStatus> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    throw new Error('ذخیره‌سازی پوشه در این محیط مرورگر در دسترس نیست.');
  }
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('این مرورگر انتخاب پوشهٔ پایدار را پشتیبانی نمی‌کند. برای این دستگاه به نسخهٔ همراه بومی نیاز است.');
  }
  const handle = await picker({ mode: 'readwrite' });
  const permission = await handle.requestPermission({ mode: 'readwrite' });
  if (permission !== 'granted') throw new Error('مجوز نوشتن در پوشه داده نشد.');
  await storeDirectoryHandle(handle);
  return {
    supported: true,
    connected: true,
    permission,
    folderName: handle.name,
  };
}

export async function getWorkspaceFolderStatus(): Promise<WorkspaceFolderStatus> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined' ||
      typeof (window as DirectoryPickerWindow).showDirectoryPicker !== 'function') {
    return { supported: false, connected: false, permission: 'unknown' };
  }
  const handle = await loadDirectoryHandle();
  if (!handle) return { supported: true, connected: false, permission: 'unknown' };
  const permission = await handle.queryPermission({ mode: 'readwrite' });
  return {
    supported: true,
    connected: true,
    permission,
    folderName: handle.name,
  };
}

export async function writeWorkspaceFolderSnapshot(snapshot: unknown): Promise<void> {
  writeQueue = writeQueue.catch(() => undefined).then(async () => {
    const handle = await loadDirectoryHandle();
    if (!handle) return;
    const permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted') return;
    const raw = JSON.stringify(snapshot, null, 2);
    if (new TextEncoder().encode(raw).byteLength > MAX_SNAPSHOT_BYTES) throw new Error('نسخهٔ فضای کاری از سقف اندازهٔ فایل بیشتر است.');
    const file = await handle.getFileHandle(SNAPSHOT_FILE, { create: true });
    const writable = await file.createWritable();
    try {
      await writable.write(raw);
      await writable.close();
      lastWrittenDigest = contentFingerprint(raw);
      await storeLastWrittenDigest(lastWrittenDigest);
    } catch (error) {
      await writable.abort?.().catch(() => undefined);
      throw error;
    }
  });
  return writeQueue;
}

export interface BackupArchiveFile { name: string; lastModified: number; }

export function selectNewestBackupFiles(files: BackupArchiveFile[], keep = 3): BackupArchiveFile[] {
  const safeKeep = Math.max(1, Math.min(3, Math.floor(keep)));
  return [...files]
    .filter((file) => file.name.startsWith('hesab-backup-') && file.name.endsWith('.bhesab.enc.json'))
    .sort((a, b) => b.lastModified - a.lastModified || b.name.localeCompare(a.name))
    .slice(0, safeKeep);
}

/** Save and verify an encrypted backup before pruning older archive files. */
export async function writeEncryptedBackupArchive(envelope: unknown): Promise<{ fileName: string; retained: number }> {
  const handle = await loadDirectoryHandle();
  if (!handle) throw new Error('ابتدا پوشهٔ بکاپ این دستگاه را انتخاب کنید.');
  if (await handle.queryPermission({ mode: 'readwrite' }) !== 'granted') {
    throw new Error('مجوز نوشتن در پوشهٔ بکاپ نیازمند تأیید دوباره است.');
  }
  const raw = JSON.stringify(envelope, null, 2);
  if (new TextEncoder().encode(raw).byteLength > MAX_SNAPSHOT_BYTES) throw new Error('حجم بکاپ از سقف مجاز پوشه بیشتر است.');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const random = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
  const fileName = 'hesab-backup-' + stamp + '-' + random + '.bhesab.enc.json';
  const file = await handle.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  try { await writable.write(raw); await writable.close(); }
  catch (error) { await writable.abort?.().catch(() => undefined); throw error; }
  const saved = await (await handle.getFileHandle(fileName)).getFile();
  if (saved.size !== new TextEncoder().encode(raw).byteLength || await saved.text() !== raw) {
    throw new Error('راستی‌آزمایی فایل بکاپ محلی ناموفق بود؛ نسخه‌های قبلی حفظ شدند.');
  }
  const archive: BackupArchiveFile[] = [];
  for await (const entry of handle.values()) {
    if (!entry.name.startsWith('hesab-backup-') || !entry.name.endsWith('.bhesab.enc.json')) continue;
    if (!('getFile' in entry)) continue;
    try { archive.push({ name: entry.name, lastModified: (await entry.getFile()).lastModified }); } catch { /* Ignore unreadable entries; never delete them. */ }
  }
  const retained = selectNewestBackupFiles(archive, 3);
  const keepNames = new Set(retained.map((item) => item.name));
  for (const item of archive) {
    if (keepNames.has(item.name)) continue;
    await handle.removeEntry(item.name);
  }
  return { fileName, retained: retained.length };
}

export async function disconnectWorkspaceFolder(): Promise<void> {
  const db = await openHandleDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('قطع اتصال پوشه ناموفق بود.'));
    });
  } finally {
    db.close();
  }
  lastWrittenDigest = '';
  await storeLastWrittenDigest('');
}

export function watchWorkspaceFolder(
  onExternalChange: (raw: string) => void,
  onError?: (error: Error) => void,
  intervalMs = 4000,
): () => void {
  let stopped = false;
  let checking = false;
  let lastObserved = '';
  let timer: number | undefined;
  const check = async () => {
    if (stopped || checking || document.visibilityState !== 'visible') return;
    checking = true;
    try {
      const handle = await loadDirectoryHandle();
      if (!handle || await handle.queryPermission({ mode: 'readwrite' }) !== 'granted') return;
      const raw = await readSnapshotText(handle);
      if (raw === null) return;
      if (!lastObserved) {
        const baseline = await loadLastWrittenDigest();
        lastObserved = baseline ?? contentFingerprint(raw);
        if (baseline === null || contentFingerprint(raw) === baseline) return;
      }
      const digest = contentFingerprint(raw);
      if (digest !== lastObserved) {
        lastObserved = digest;
        if (digest !== lastWrittenDigest) {
          parseWorkspaceFolderSnapshot(raw);
          onExternalChange(raw);
        }
      }
    } catch (error) {
      onError?.(error instanceof Error ? error : new Error('خواندن پوشهٔ کاری ناموفق بود.'));
    } finally {
      checking = false;
    }
  };
  void check();
  timer = window.setInterval(() => { void check(); }, Math.max(1500, intervalMs));
  return () => {
    stopped = true;
    if (timer !== undefined) window.clearInterval(timer);
  };
}
