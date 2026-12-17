const DEVICE_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const MAX_INVITATION_MS = 15 * 60 * 1000;\nimport type { MeshSigningIdentity } from './meshDeviceIdentity';

export type MeshPairingInvitation = {
  version: 1;
  deviceId: string;
  publicKeySpki: string;
  invitationId: string;
  issuedAt: number;
  expiresAt: number;
};

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** Create a public, short-lived pairing challenge. It contains no bearer credential. */
export async function createMeshPairingInvitation(
  deviceId: string,
  publicKeySpki: string,
  now = Date.now(),
): Promise<MeshPairingInvitation> {
  if (!DEVICE_ID.test(deviceId) || !Number.isSafeInteger(now) || !publicKeySpki) {
    throw new Error('هویت دستگاه برای ساخت دعوت‌نامه معتبر نیست.');
  }
  const keyBytes = Uint8Array.from(atob(publicKeySpki), character => character.charCodeAt(0));
  await crypto.subtle.importKey('spki', keyBytes, {name:'Ed25519'}, true, ['verify']);
  const secret = crypto.getRandomValues(new Uint8Array(32));
  return {
    version: 1,
    deviceId,
    publicKeySpki,
    invitationId: encodeBase64Url(secret),
    issuedAt: now,
    expiresAt: now + MAX_INVITATION_MS,
  };
}

/** Validate the public challenge shape and expiry; this does not consume its ID or install peer credentials. */
export async function parseMeshPairingInvitation(
  input: string,
  now = Date.now(),
): Promise<MeshPairingInvitation> {
  let value: unknown;
  try { value = JSON.parse(input); } catch { throw new Error('قالب دعوت‌نامه قابل‌خواندن نیست.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('ساختار دعوت‌نامه معتبر نیست.');
  const invite = value as Record<string, unknown>;
  const allowedFields = new Set(['version','deviceId','publicKeySpki','invitationId','issuedAt','expiresAt']);
  if (Object.keys(invite).some(key => !allowedFields.has(key))) {
    throw new Error('دعوت‌نامه فقط باید شامل اطلاعات عمومی چالش باشد.');
  }
  if (invite.version !== 1 || typeof invite.deviceId !== 'string' || !DEVICE_ID.test(invite.deviceId) ||
      typeof invite.publicKeySpki !== 'string' || invite.publicKeySpki.length > 2048 ||
      typeof invite.invitationId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(invite.invitationId) ||
      !Number.isSafeInteger(invite.issuedAt) || !Number.isSafeInteger(invite.expiresAt)) {
    throw new Error('فیلدهای دعوت‌نامه معتبر نیستند.');
  }
  const issuedAt = invite.issuedAt as number;
  const expiresAt = invite.expiresAt as number;
  if (!Number.isSafeInteger(now) || issuedAt > now + 60_000 || expiresAt <= now ||
      expiresAt <= issuedAt || expiresAt - issuedAt > MAX_INVITATION_MS) {
    throw new Error('دعوت‌نامه منقضی یا از نظر زمانی نامعتبر است.');
  }
  try {
    const keyBytes = Uint8Array.from(atob(invite.publicKeySpki), character => character.charCodeAt(0));
    await crypto.subtle.importKey('spki', keyBytes, {name:'Ed25519'}, true, ['verify']);
  } catch {
    throw new Error('کلید عمومی Ed25519 در دعوت‌نامه معتبر نیست.');
  }
  return {
    version: 1,
    deviceId: invite.deviceId,
    publicKeySpki: invite.publicKeySpki,
    invitationId: invite.invitationId,
    issuedAt,
    expiresAt,
  };
}


export type MeshPairingResponse = {
  version: 1;
  invitationId: string;
  inviterDeviceId: string;
  responderDeviceId: string;
  publicKeySpki: string;
  token: string;
  expiresAt: number;
};

/** Build a responder-side credential offer; the private key signs locally and never leaves WebCrypto. */
export async function createMeshPairingResponse(
  invitationInput: MeshPairingInvitation,
  identity: MeshSigningIdentity,
  now = Date.now(),
): Promise<{response:MeshPairingResponse; rawBody:string; signatureHeaders:Record<string,string>; fingerprint:string}> {
  const invitation = await parseMeshPairingInvitation(JSON.stringify(invitationInput),now);
  if (!identity || !DEVICE_ID.test(identity.deviceId) || identity.deviceId === invitation.deviceId ||
      typeof identity.signRequest !== 'function') {
    throw new Error('هویت دستگاه پاسخ‌دهنده برای جفت‌سازی معتبر نیست.');
  }
  const token = encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const response: MeshPairingResponse = {
    version:1,
    invitationId:invitation.invitationId,
    inviterDeviceId:invitation.deviceId,
    responderDeviceId:identity.deviceId,
    publicKeySpki:identity.publicKeySpki,
    token,
    expiresAt:invitation.expiresAt,
  };
  const rawBody = JSON.stringify(response);
  const signatureHeaders = await identity.signRequest('POST','/pairing/accept',rawBody);
  const keyBytes = Uint8Array.from(atob(identity.publicKeySpki),character=>character.charCodeAt(0));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',keyBytes));
  const fingerprint = Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
  return {response,rawBody,signatureHeaders,fingerprint};
}
