import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { readSnapshot, validate } from '../strategy/validate';

const privateDir = 'strategy/private';
const raw = readSnapshot(privateDir + '/strategy-data');
const { snapshot, warnings } = validate(raw);
const version = snapshot.metadata.dataset_version;
const literal = (text: string) => "'" + text.replaceAll("'", "''") + "'";
const lines = [
  '-- Private Strategy Explorer seed. Execute against a private SQLite database.',
  'BEGIN IMMEDIATE;',
  'CREATE TABLE IF NOT EXISTS strategy_snapshot_parts (',
  '  dataset_version TEXT NOT NULL, section TEXT NOT NULL, part INTEGER NOT NULL, payload TEXT NOT NULL,',
  '  PRIMARY KEY (dataset_version, section, part)',
  ');',
  'DELETE FROM strategy_snapshot_parts WHERE dataset_version = ' + literal(version) + ';',
];

for (const [section, value] of Object.entries(raw)) {
  // Split on code point boundaries and leave room for escaping within SQLite statement limits.
  const chunks = JSON.stringify(value).match(/.{1,12000}/gsu) ?? [];
  for (const [index, chunk] of chunks.entries()) {
    lines.push(
      'INSERT INTO strategy_snapshot_parts (dataset_version, section, part, payload) VALUES (' +
        [literal(version), literal(section), index, literal(chunk)].join(', ') +
        ');',
    );
  }
}

lines.push(
  'CREATE VIEW IF NOT EXISTS strategy_sections AS',
  "SELECT dataset_version, section, json(group_concat(payload, '')) AS payload",
  'FROM (SELECT * FROM strategy_snapshot_parts ORDER BY dataset_version, section, part)',
  'GROUP BY dataset_version, section;',
);
for (const section of ['objectives', 'relationships', 'kpis', 'initiatives', 'decision_rules']) {
  lines.push(
    'CREATE VIEW IF NOT EXISTS strategy_' + section + ' AS',
    "SELECT s.dataset_version, json_extract(row.value, '$.id') AS id, row.value AS payload",
    'FROM strategy_sections AS s, json_each(s.payload) AS row WHERE s.section = ' + literal(section) + ';',
  );
}
lines.push(
  'CREATE VIEW IF NOT EXISTS strategy_scorecard_dependencies AS',
  "SELECT s.dataset_version, json_extract(row.value, '$.id') AS id, row.value AS payload",
  "FROM strategy_sections AS s, json_each(s.payload, '$.scorecard_dependencies') AS row",
  "WHERE s.section = 'supporting_context';",
  'COMMIT;',
);
const destination = privateDir + '/sql';
mkdirSync(destination, { recursive: true, mode: 0o700 });
const output = destination + '/' + version + '.sql';
const temporary = output + '.' + process.pid + '.tmp';
writeFileSync(temporary, lines.join('\n') + '\n', { mode: 0o600, flag: 'wx' });
renameSync(temporary, output);
console.log('Wrote ' + output + ' from the validated snapshot (' + warnings.length + ' draft gap warnings).');
