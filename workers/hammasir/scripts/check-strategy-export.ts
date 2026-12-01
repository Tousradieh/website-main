import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readSnapshot, validate } from '../strategy/validate';

const { snapshot: d } = validate(readSnapshot('strategy/private/strategy-data'));
const privateText = [
  'word_table_index',
  'source_tables.json',
  d.strategy.statement,
  ...d.relationships.map((e) => e.mechanism),
  ...d.objectives.map((n) => n.description),
  ...d.kpis.map((k) => k.formula),
  ...d.metadata.sources.map((r) => r.filename),
].filter((s): s is string => !!s);
const privateNames = new Set(readdirSync('strategy/private/strategy-data'));
let count = 0;
function scan(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(path);
      continue;
    }
    if (privateNames.has(entry.name)) throw new Error('Private seed filename in export: ' + path);
    if (!/\.(js|html|txt|css|json|map|xml)$/i.test(entry.name)) continue;
    const body = readFileSync(path, 'utf8');
    if (privateText.some((s) => body.includes(s))) throw new Error('Private strategy content in export: ' + path);
    count++;
  }
}
scan('../../out');
if (!count) throw new Error('Build the static site before scanning its export.');
console.log(
  count + ' exported assets checked for private strategy text, formulas, references and seed filenames.',
);
