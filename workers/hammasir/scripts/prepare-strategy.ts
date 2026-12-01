import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readSnapshot, validate } from '../strategy/validate';

const dir = 'src/strategy/generated';
const target = dir + '/snapshot.json';
function writeAtomic(content: string) {
  if (existsSync(target) && readFileSync(target, 'utf8') === content) return;
  mkdirSync(dir, { recursive: true });
  const tmp = dir + '/' + process.pid + '.tmp';
  writeFileSync(tmp, content, { mode: 0o600 });
  renameSync(tmp, target);
}
try {
  const { snapshot, warnings } = validate(readSnapshot('strategy/private/strategy-data'));
  if (process.argv.includes('--check')) console.log(warnings.join('\n'));
  else {
    // Bind lazy reads to these exact projected records, even if an author reuses a version label.
    const revision = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex').slice(0, 20);
    writeAtomic(JSON.stringify({ snapshot, revision }));
  }
  console.log(
    `Strategy ${snapshot.metadata.dataset_version}: ${snapshot.objectives.length} objectives, ${snapshot.relationships.length} relationships, ${warnings.length} draft gap warnings.`,
  );
} catch (error) {
  if (process.env.STRATEGY_LOCAL_DEV !== '1') throw error;
  console.error(error instanceof Error ? error.message : 'Invalid strategy snapshot');
  if (!existsSync(target)) writeAtomic(JSON.stringify({ snapshot: null, revision: null }));
  console.warn('Local Worker kept its previous strategy payload. Other portal features remain available.');
}
