import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { readSnapshot, validate } from '../strategy/validate';
import { edgeView, graphView, objectiveView, unitView } from '../src/strategy/views';
import { canViewStrategy } from '../src/strategy';
import type { Employee } from '../src/auth';
import { corsHeaders } from '../src/http';
import { neighborhood, projectGraph } from '../../../lib/strategy/graph';

const raw = readSnapshot('strategy/private/strategy-data');
const { snapshot: d, warnings } = validate(raw);
const g = graphView(d);
let passes = 0;
function test(name: string, fn: () => void) {
  fn();
  passes++;
  console.log('PASS', name);
}
test('initial seed counts and gaps', () => {
  assert.deepEqual([g.objectives.length, g.views.management.objective_ids.length, g.edges.length], [29, 25, 50]);
  assert.ok(warnings.some((w) => w.includes('confirmed owner')) && warnings.some((w) => w.includes('untested')));
});
test('direct, multihop, delayed and cycle-safe traversal', () => {
  const reach = neighborhood(g.edges, 'P3', 'out');
  for (const id of ['HP4', 'R-P4-C1', 'R-C1-F4', 'R-F4-F1', 'R-P3-F5']) assert.ok(reach.links.has(id));
  assert.ok(!reach.direct.has('R-C1-F4') && reach.direct.has('HP4') && !reach.links.has('R-F7-F2-NEXT'));
  assert.ok(neighborhood(g.edges, 'P3', 'in').nodes.has('P1'));
  const e = g.edges[0];
  assert.equal(
    neighborhood([e, { ...e, id: 'reverse', source_id: e.target_id, target_id: e.source_id }], e.source_id, 'out')
      .links.size,
    2,
  );
});
test('projections and curated paths only use recorded edges', () => {
  assert.ok(!projectGraph(g, {}, '', 'all', false, false).visible.has('P12'));
  assert.ok(projectGraph(g, {}, 'P12', 'out', false, false).visible.has('P12'));
  assert.ok(projectGraph(g, {}, 'P3', 'in', false, false).visible.has('P1'));
  assert.ok(
    !g.edges.some(
      (e) => (e.source_id === 'C6' && e.target_id === 'F2') || (e.source_id === 'P8' && e.target_id === 'P1'),
    ),
  );
  for (const p of g.paths)
    assert.deepEqual(
      projectGraph(g, { path: p.id }, '', 'all', false, false).highlightEdges,
      new Set(p.relationship_ids),
    );
  assert.ok(projectGraph(g, {}, '', 'all', false, true).edges.some((e) => e.time_lag));
});
test('segment, product and combined scopes', () => {
  const filtered = projectGraph(g, { customer: 'S4' }, 'C3', 'out', false, false);
  assert.ok(!filtered.highlightNodes.has('F2') && !filtered.highlightEdges.has('H10'));
  assert.deepEqual(g.objectives.find((n) => n.id === 'C4')!.customer_ids, ['S4']);
  const both = projectGraph(g, { customer: 'S4', product: 'G6' }, '', 'all', false, false);
  assert.deepEqual([...both.highlightEdges], ['R-P3-C4']);
  for (const filter of [{ product: 'G7' }, { customer: 'S6' }, { theme: 'ST1' }])
    assert.equal(projectGraph(g, filter, '', 'all', false, false).highlightNodes.size, 0);
});
test('canonical citations, ownership, historic targets and unknown IDs', () => {
  assert.ok(edgeView(d, 'R-P8-F6')!.sources.length > 1);
  assert.ok(edgeView(d, 'R-P2-C3')!.conditions);
  assert.ok(d.kpis.every((k) => k.actual_value === null && k.baseline === null));
  assert.deepEqual(
    Object.fromEntries(d.kpis.filter((k) => k.target).map((k) => [k.id, k.target])),
    JSON.parse(readFileSync('strategy/private/regression/0.1.0-draft-targets.json', 'utf8')),
  );
  assert.ok(d.kpis.every((k) => !k.target || k.target.approval_status === 'unconfirmed'));
  assert.ok(!d.unit_contributions.some((r) => r.is_accountable_owner));
  assert.ok(unitView(d, d.activities[0].unit_ids[0])!.activities.some((a) => a.id === d.activities[0].id));
  assert.equal(objectiveView(d, 'unknown'), null);
  const output = JSON.stringify([g, objectiveView(d, 'F1'), edgeView(d, 'HP4')]);
  for (const secret of [
    'sha256',
    'source_tables',
    'success_factors_public',
    'word_table_index',
    'focus_assessment',
  ])
    assert.ok(!output.includes(secret));
});
test('draft and approved permissions are independent', () => {
  const manager = { is_manager: 1, strategy_reviewer: 0 } as Employee;
  const reviewer = { is_manager: 0, strategy_reviewer: 1 } as Employee;
  assert.ok(!canViewStrategy(manager, 'draft') && canViewStrategy(manager, 'approved'));
  assert.ok(canViewStrategy(reviewer, 'draft') && !canViewStrategy(reviewer, 'approved'));
});
test('only listed browser origins receive a CORS grant under an explicit allowlist', () => {
  const site = 'https://portal.example';
  function grant(origin: string, allowed = site) {
    const request = new Request('https://worker.example/api/strategy/graph', { headers: { Origin: origin } });
    return corsHeaders({ ALLOWED_ORIGIN: allowed }, request)['Access-Control-Allow-Origin'];
  }
  assert.equal(grant(site), site);
  assert.equal(grant('https://unlisted.example'), undefined);
  assert.equal(grant('null'), undefined);
  assert.equal(grant(site, '*'), '*');
});
function invalid(change: (r: typeof d) => void, match: RegExp) {
  const copy = structuredClone(raw);
  change(copy as unknown as typeof d);
  assert.throws(() => validate(copy), match);
}
test('broken references, duplicates, cycles, path, schema, status and target rejection', () => {
  invalid((r) => {
    r.relationships[0].source_id = 'absent';
  }, /unknown absent/);
  invalid((r) => {
    r.objectives.push(r.objectives[0]);
  }, /duplicate F1/);
  invalid((r) => {
    r.relationships.push({ ...r.relationships[0], id: 'cycle', source_id: 'C7', target_id: 'C1' });
  }, /within-period cycle/);
  invalid((r) => {
    r.value_paths[0].relationship_ids[0] = 'HP4';
  }, /incorrect edge HP4/);
  invalid((r) => {
    r.relationships[0].relationship_type = 'vertical';
  }, /incorrect perspective type/);
  invalid((r) => {
    r.kpis[0].target!.value = NaN;
  }, /finite number/);
  invalid((r) => {
    r.map_views.management.groups[0].objective_ids.pop();
  }, /inconsistent objective set/);
  invalid((r) => {
    r.metadata.approval_status = 'approved';
    r.metadata.approved_at = '2026-01-01';
  }, /requires approval/);
});
test('extended and partial content uses stable references and preserves nulls', () => {
  const extended = structuredClone(raw),
    r = extended as unknown as typeof d;
  r.objectives.push({
    ...r.objectives[0],
    id: 'EXTRA',
    title: 'هدف آزمایشی '.repeat(30),
    description: null,
    management_visible: false,
    management_parent_id: 'F1',
  });
  r.map_views.detailed.objective_ids.push('EXTRA');
  r.relationships.push({ ...r.relationships[0], id: 'NEW-EDGE', source_id: 'EXTRA', target_id: 'F1' });
  r.units.proposed_units.push({ ...r.units.proposed_units[0], id: 'NEW-UNIT' });
  r.unit_contributions.push({
    ...r.unit_contributions[0],
    id: 'NEW-CONTRIBUTION',
    objective_id: 'EXTRA',
    unit_id: 'NEW-UNIT',
  });
  r.kpis = [];
  r.activities = [];
  const next = validate(extended).snapshot;
  assert.ok(projectGraph(graphView(next), {}, 'EXTRA', 'out', false, false).highlightEdges.has('NEW-EDGE'));
  assert.deepEqual(objectiveView(next, 'EXTRA')!.kpis, []);
  assert.equal(unitView(next, 'NEW-UNIT')!.assignments[0].objective_id, 'EXTRA');
});
console.log(passes + ' strategy test groups passed.');
