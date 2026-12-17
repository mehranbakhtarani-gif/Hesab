import {
  closeSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync, readFileSync,
  readdirSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { isValidDeviceId } from './device-scope.mjs';
import { atomicStoreMessage } from './spool-store.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');

function validateRelativePath(path) {
  if (typeof path !== 'string' || path.includes('\\') || path.startsWith('/') || path.split('/').length !== 2) {
    throw new Error('Invalid spool backup path');
  }
  const [directory,file] = path.split('/');
  const replay = directory === '.replay' && /^[a-f0-9]{64}\.json$/.test(file);
  const rateLimit = directory === '.replay' && /^rate-[a-f0-9]{64}\.json$/.test(file);\n  const mailbox = isValidDeviceId(directory) && /^[a-zA-Z0-9_-]{1,80}\.json$/.test(file);
  if (!replay && !rateLimit && !mailbox) throw new Error('Invalid spool backup path');
  return {directory,file};
}

function collectFiles(root, current = root, output = []) {
  for (const entry of readdirSync(current,{withFileTypes:true})) {
    if (entry.name.startsWith('.tmp-')) continue;
    const fullPath = join(current,entry.name);
    if (entry.isDirectory()) collectFiles(root,fullPath,output);
    else if (entry.isFile()) output.push(fullPath);
  }
  return output;
}

function syncDirectory(directory) {
  const fd = openSync(directory,'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

export function createSpoolBackup(spoolDirectory, backupPath) {
  const root = resolve(spoolDirectory);
  const destination = resolve(backupPath);
  if (!existsSync(root)) throw new Error('Spool directory does not exist');
  if (destination.startsWith(root + sep)) throw new Error('Backup file must be outside the spool directory');
  const files = collectFiles(root).map(fullPath => {
    const path = relative(root,fullPath).split(sep).join('/');
    validateRelativePath(path);
    const content = readFileSync(fullPath);
    return {path,sha256:hash(content),contentBase64:content.toString('base64')};
  }).sort((a,b) => a.path.localeCompare(b.path));
  const document = JSON.stringify({format:'hesab-mesh-spool-backup-v1',createdAt:new Date().toISOString(),files});
  const directory = dirname(destination);
  mkdirSync(directory,{recursive:true,mode:0o700});
  const temporary = destination + '.tmp-' + randomUUID();
  let fd;
  try {
    fd = openSync(temporary,'wx',0o600);
    writeFileSync(fd,document,'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    linkSync(temporary,destination);
    syncDirectory(directory);
  } finally {
    if (fd !== undefined) closeSync(fd);
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    syncDirectory(directory);
  }
  return {fileCount:files.length,byteLength:Buffer.byteLength(document),path:destination};
}

export function restoreSpoolBackup(backupPath, spoolDirectory) {
  const document = JSON.parse(readFileSync(backupPath,'utf8'));
  if (!document || document.format !== 'hesab-mesh-spool-backup-v1' || !Array.isArray(document.files)) {
    throw new Error('Unsupported spool backup format');
  }
  const validated = [];
  const paths = new Set();
  for (const item of document.files) {
    const {directory,file} = validateRelativePath(item?.path);
    if (paths.has(item.path)) throw new Error('Duplicate spool backup path');
    paths.add(item.path);
    if (typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256) ||
        typeof item.contentBase64 !== 'string') throw new Error('Invalid spool backup entry');
    const content = Buffer.from(item.contentBase64,'base64');
    if (content.toString('base64') !== item.contentBase64 || hash(content) !== item.sha256) {
      throw new Error('Spool backup checksum mismatch');
    }
    validated.push({directory,file,content:content.toString('utf8')});
  }
  const root = resolve(spoolDirectory);
  mkdirSync(root,{recursive:true,mode:0o700});
  for (const item of validated) {
    const targetDirectory = join(root,item.directory);
    const stored = atomicStoreMessage(targetDirectory,item.file,item.content);
    if (stored === 'conflict') throw new Error('Restore conflict at ' + item.directory + '/' + item.file);
  }
  return {restored:validated.length};
}
