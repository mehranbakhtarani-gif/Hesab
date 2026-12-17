import { createSpoolBackup, restoreSpoolBackup } from './spool-backup.mjs';

const [command, first, second] = process.argv.slice(2);
if (!['backup','restore'].includes(command) || !first || !second) {
  console.error('Usage: node mesh-node/backup-cli.mjs backup <spool-directory> <backup-file>');
  console.error('   or: node mesh-node/backup-cli.mjs restore <backup-file> <spool-directory>');
  process.exitCode = 2;
} else {
  try {
    const result = command === 'backup'
      ? createSpoolBackup(first,second)
      : restoreSpoolBackup(first,second);
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
