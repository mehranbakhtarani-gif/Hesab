import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, createPublicKey } from 'node:crypto';
import { isValidDeviceId } from './device-scope.mjs';

function validateInvitation(value, expectedDeviceId, now) {
  const fields=['version','deviceId','publicKeySpki','invitationId','issuedAt','expiresAt'];
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== fields.length || fields.some(field=>!Object.hasOwn(value,field)) ||
      value.version!==1 || !isValidDeviceId(value.deviceId) || value.deviceId!==expectedDeviceId ||
      typeof value.publicKeySpki!=='string' || value.publicKeySpki.length>2048 ||
      typeof value.invitationId!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(value.invitationId) ||
      !Number.isSafeInteger(value.issuedAt) || !Number.isSafeInteger(value.expiresAt) ||
      !Number.isSafeInteger(now) || value.issuedAt>now+60_000 || value.expiresAt<=now ||
      value.expiresAt<=value.issuedAt || value.expiresAt-value.issuedAt>15*60*1000) {
    throw new Error('Invalid or expired pairing challenge');
  }
  let key;
  try {
    const der=Buffer.from(value.publicKeySpki,'base64');
    if(der.toString('base64')!==value.publicKeySpki) throw new Error('non-canonical');
    key=createPublicKey({key:der,format:'der',type:'spki'});
  } catch { throw new Error('Invalid pairing challenge public key'); }
  if(key.asymmetricKeyType!=='ed25519') throw new Error('Pairing challenge key must be Ed25519');
  return Object.freeze({version:1,deviceId:value.deviceId,publicKeySpki:value.publicKeySpki,
    invitationId:value.invitationId,issuedAt:value.issuedAt,expiresAt:value.expiresAt});
}

function syncDirectory(directory) {
  const fd=openSync(directory,'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

function fileFor(directory, invitationId) {
  return join(directory,createHash('sha256').update(invitationId).digest('hex')+'.json');
}

export function savePairingChallenge(directory, value, expectedDeviceId, now=Date.now()) {
  const invitation=validateInvitation(value,expectedDeviceId,now);
  mkdirSync(directory,{recursive:true,mode:0o700});
  const target=fileFor(directory,invitation.invitationId);
  let fd;
  try {
    fd=openSync(target,'wx',0o600);
    writeFileSync(fd,JSON.stringify(invitation),'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd=undefined;
    syncDirectory(directory);
    return invitation;
  } catch(error) {
    if(error.code==='EEXIST') throw new Error('Pairing challenge already registered');
    throw error;
  } finally { if(fd!==undefined) closeSync(fd); }
}

export function readPairingChallenge(directory, invitationId, expectedDeviceId, now=Date.now()) {
  if(typeof invitationId!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(invitationId) || !existsSync(directory)) return null;
  let value;
  try { value=JSON.parse(readFileSync(fileFor(directory,invitationId),'utf8')); }
  catch(error) { if(error.code==='ENOENT') return null; throw new Error('Pairing challenge storage is corrupt'); }
  try { return validateInvitation(value,expectedDeviceId,now); }
  catch { return null; }
}

export function removePairingChallenge(directory, invitationId) {
  if(typeof invitationId!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(invitationId)) return false;
  try { unlinkSync(fileFor(directory,invitationId)); syncDirectory(directory); return true; }
  catch(error) { if(error.code==='ENOENT') return false; throw error; }
}
