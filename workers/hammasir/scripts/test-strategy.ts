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
const consolidated = d.metadata.dataset_version === '0.2.0-draft';
test('report counts and gap warnings', () => {
  if (consolidated) {
    assert.deepEqual(
      [g.objectives.length, g.edges.length, d.kpis.length, g.themes.length, d.initiatives.length],
      [26, 66, 46, 4, 5],
    );
    assert.equal(d.objectives.filter((o) => d.kpis.some((k) => k.objective_id === o.id)).length, 26);
    assert.deepEqual(
      new Set(
        d.relationships.filter((e) => e.relationship_type === 'cross_layer_direct').map((e) => e.source_id),
      ),
      new Set(['P2', 'P10']),
    );
  }
  assert.ok(warnings.some((w) => w.includes('confirmed owner')) && warnings.some((w) => w.includes('untested')));
});
test('direct, multihop, delayed and cycle-safe traversal', () => {
  const edge = g.edges.find((e) => !e.time_lag)!;
  const delayed = { ...edge, id: 'TEST-DELAY', time_lag: 'next_period' as const };
  const reverse = { ...edge, id: 'TEST-REVERSE', source_id: edge.target_id, target_id: edge.source_id };
  const reach = neighborhood([edge, delayed, reverse], edge.source_id, 'out');
  assert.equal(reach.links.size, 2);
  assert.ok(reach.direct.has(edge.id) && !reach.direct.has(reverse.id) && !reach.links.has(delayed.id));
  if (consolidated) assert.ok(neighborhood(g.edges, 'L3', 'out').nodes.has('F1'));
});
test('projections and curated paths only use recorded edges', () => {
  assert.deepEqual(
    projectGraph(g, {}, '', 'all', false, false).visible,
    new Set(g.views.management.objective_ids),
  );
  assert.deepEqual(projectGraph(g, {}, '', 'all', true, false).visible, new Set(g.views.detailed.objective_ids));
  for (const p of g.paths)
    assert.deepEqual(
      projectGraph(g, { path: p.id }, '', 'all', false, false).highlightEdges,
      new Set(p.relationship_ids),
    );
});
test('segment, product and combined scopes', () => {
  if (!consolidated) return;
  const filtered = projectGraph(g, { customer: 'S4' }, 'C3', 'out', false, false);
  assert.ok(!filtered.highlightNodes.has('F2') && filtered.highlightNodes.has('F3'));
  assert.deepEqual(g.objectives.find((n) => n.id === 'C3')!.customer_ids, ['S4']);
  const both = projectGraph(g, { customer: 'S4', product: 'G6' }, '', 'all', false, false);
  assert.deepEqual(both.highlightEdges, new Set(['V6', 'V7', 'VF4']));
  assert.equal(projectGraph(g, { customer: 'S5' }, '', 'all', false, false).highlightNodes.size, 0);
});
test('scorecard definitions, draft ownership and API projection', () => {
  if (consolidated) {
    const byId = new Map(d.kpis.map((k) => [k.id, k]));
    assert.equal(byId.get('F1.2')?.target?.value, 15);
    assert.equal(byId.get('F6.1')?.target?.operator, 'lte');
    assert.equal(byId.get('F6.1')?.target?.value, 120);
    assert.equal(byId.get('F6.2')?.target?.value, 150);
    assert.ok(byId.get('F5.1')?.target_summary && byId.get('F5.1')?.reported_baseline);
    assert.ok(d.kpis.every((k) => k.actual_value === null && k.baseline === null));
    assert.ok(d.initiatives.every((i) => i.schedule && i.kpi_ids.length));
    assert.ok(unitView(d, 'CUR-2')?.activities.length);
  } else if (d.metadata.dataset_version === '0.1.0-draft') {
    assert.deepEqual(
      Object.fromEntries(d.kpis.filter((k) => k.target).map((k) => [k.id, k.target])),
      JSON.parse(readFileSync('strategy/private/regression/0.1.0-draft-targets.json', 'utf8')),
    );
  }
  assert.equal(objectiveView(d, 'unknown'), null);
  const output = JSON.stringify([g, objectiveView(d, 'F1'), edgeView(d, g.edges[0].id)]);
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
    r.relationships.push({
      ...r.relationships[0],
      id: 'cycle',
      source_id: r.relationships[0].target_id,
      target_id: r.relationships[0].source_id,
    });
  }, /within-period cycle/);
  invalid((r) => {
    r.value_paths[0].relationship_ids[0] = r.value_paths[0].relationship_ids[1];
  }, /incorrect edge/);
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
  r.relationships.push({
    ...r.relationships[0],
    id: 'NEW-EDGE',
    source_id: 'EXTRA',
    target_id: 'F1',
    relationship_type: 'horizontal',
  });
  r.units.proposed_units.push({ ...r.units.proposed_units[0], id: 'NEW-UNIT' });
  r.unit_contributions.push({
    ...r.unit_contributions[0],
    id: 'NEW-CONTRIBUTION',
    objective_id: 'EXTRA',
    unit_id: 'NEW-UNIT',
  });
  r.activities = [];
  const next = validate(extended).snapshot;
  assert.ok(projectGraph(graphView(next), {}, 'EXTRA', 'out', false, false).highlightEdges.has('NEW-EDGE'));
  assert.deepEqual(objectiveView(next, 'EXTRA')!.kpis, []);
  assert.equal(unitView(next, 'NEW-UNIT')!.assignments[0].objective_id, 'EXTRA');
});
console.log(passes + ' strategy test groups passed.');
