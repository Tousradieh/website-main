import { decodeArchive, decodeSnapshot } from './contract';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const files =
  'metadata strategy perspectives themes products customers value_propositions business_scope processes value_chain objectives relationships value_paths map_views units unit_contributions activities kpis initiatives decision_rules supporting_context source_tables data_gaps'.split(
    ' ',
  );
export function readSnapshot(dir: string): Record<string, unknown> {
  return Object.fromEntries(
    files.map((name) => {
      try {
        return [name, JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))];
      } catch {
        throw new Error(name + '.json: missing or invalid JSON');
      }
    }),
  );
}
export function validate(raw: Record<string, unknown>) {
  const d = decodeSnapshot(raw, 'strategy-data');
  const errors: string[] = [],
    warnings: string[] = [];
  function check(ok: unknown, message: string) {
    if (!ok) errors.push(message);
  }
  function unique(values: (string | number)[], label: string) {
    const seen = new Set();
    for (const v of values) {
      check(!seen.has(v), label + ': duplicate ' + v);
      seen.add(v);
    }
  }
  const units = [...d.units.current_units, ...d.units.proposed_units];
  const collections = {
    ...d,
    units,
    clusters: d.themes.process_clusters,
    themes: d.themes.strategic_themes,
    sources: d.metadata.sources,
  };
  for (const [file, rows] of Object.entries(collections))
    if (Array.isArray(rows))
      unique(
        rows.map((r) => r.id),
        file + '.json',
      );
  const registry = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
  const refs: Record<string, Set<string>> = {};
  function register(names: string, rows: { id: string }[]) {
    for (const k of names.split(' ')) refs[k] = registry(rows);
  }
  register('document_id source_priority', d.metadata.sources);
  register(
    'objective_id objective_ids management_parent_id source_id target_id objectives_without_seed_kpi objectives_without_confirmed_owner',
    d.objectives,
  );
  register('perspective_id', d.perspectives);
  register('process_id process_ids', d.processes);
  register('cluster_id', d.themes.process_clusters);
  register('relationship_ids', d.relationships);
  register('path_id', d.value_paths);
  register('customer_ids customer_id customer_scope_ids out_of_focus_customer_ids', d.customers);
  register('product_ids product_id product_scope_ids', d.products);
  register('value_proposition_ids', d.value_propositions);
  register('unit_id unit_ids responsible_unit_ids owner_unit_ids', units);
  register('kpi_ids from_kpi_ids to_kpi_ids', d.kpis);
  function walk(v: unknown, path: string) {
    if (Array.isArray(v)) {
      for (const [i, r] of v.entries()) walk(r, path + '/' + (r?.id ?? i));
      return;
    }
    if (!v || typeof v !== 'object') return;
    for (const [k, item] of Object.entries(v)) {
      if (Object.hasOwn(refs, k) && item != null)
        for (const ref of Array.isArray(item) ? item : [item])
          check(refs[k].has(ref), path + '.' + k + ': unknown ' + ref);
      if (k === 'approval_status')
        check(['draft', 'approved', 'unconfirmed'].includes(item), path + ': invalid approval status');
      if (k === 'provenance')
        check(
          ['report', 'report_normalized', 'supplemental_proposal', 'derived_proposal'].includes(item),
          path + ': invalid provenance',
        );
      walk(item, path + '.' + k);
    }
  }
  walk(raw, 'snapshot');
  const archive = decodeArchive(raw, 'strategy-data');
  const chain = archive.value_chain;
  unique(
    archive.source_tables.tables.map((t) => t.table_number),
    'source_tables.table_number',
  );
  for (const doc of d.metadata.sources)
    check(
      doc.filename.trim() && !/[\\/]/.test(doc.filename),
      'metadata.sources/' + doc.id + ': expected a document basename',
    );
  for (const [kind, rows] of [
    ['current', d.units.current_units],
    ['proposed', d.units.proposed_units],
  ] as const)
    for (const unit of rows)
      check(
        kind === unit.structure_version || (kind === 'current' && unit.structure_version === 'reported_current'),
        'units/' + unit.id + ': incorrect structure',
      );
  unique(
    d.map_views.management.groups.map((g) => g.path_id),
    'map_views.management.groups.path_id',
  );
  unique(
    chain.activities.map((r) => r.id),
    'value_chain.activities',
  );
  unique(
    d.strategy.business_streams.map((r) => r.id),
    'strategy.business_streams',
  );
  unique(
    d.business_scope.cells.map((c) => c.product_id + '/' + c.customer_id),
    'business_scope.cells',
  );
  unique(
    d.perspectives.map((p) => p.order),
    'perspectives.order',
  );
  const objects = new Map(d.objectives.map((n) => [n.id, n]));
  const orders = new Map(d.perspectives.map((n) => [n.id, n.order]));
  const groups = d.map_views.management.groups.flatMap((g) => g.objective_ids);
  function same(a: string[], b: string[], label: string) {
    unique(a, label);
    check(a.length === b.length && b.every((id) => a.includes(id)), label + ': inconsistent objective set');
  }
  same(
    d.map_views.management.objective_ids,
    d.objectives.filter((n) => n.management_visible).map((n) => n.id),
    'map_views.management',
  );
  same(groups, d.map_views.management.objective_ids, 'map_views.management.groups');
  same(d.map_views.detailed.objective_ids, [...objects.keys()], 'map_views.detailed');
  for (const n of d.objectives) {
    if (n.management_parent_id)
      check(
        !n.management_visible && objects.get(n.management_parent_id)?.management_visible,
        n.id + ': invalid management parent',
      );
    if (n.process_id)
      check(
        d.processes.find((p) => p.id === n.process_id)?.objective_ids.includes(n.id),
        n.id + ': inconsistent process',
      );
  }
  for (const p of d.processes)
    check(
      d.themes.process_clusters.find((c) => c.id === p.cluster_id)?.process_ids.includes(p.id),
      p.id + ': inconsistent cluster',
    );
  unique(
    d.relationships.map((e) => [e.source_id, e.target_id, e.time_lag].join('/')),
    'relationships',
  );
  const adj = new Map(d.objectives.map((n) => [n.id, [] as string[]]));
  const indegree = new Map(d.objectives.map((n) => [n.id, 0]));
  const touched = new Set<string>();
  for (const e of d.relationships) {
    const a = objects.get(e.source_id),
      b = objects.get(e.target_id);
    if (!a || !b) continue;
    const delta = Math.abs(orders.get(a.perspective_id)! - orders.get(b.perspective_id)!);
    check(
      e.relationship_type === (delta === 0 ? 'horizontal' : delta === 1 ? 'vertical' : 'cross_layer_direct'),
      'relationships/' + e.id + ': incorrect perspective type',
    );
    check(a.id !== b.id && e.mechanism.trim(), 'relationships/' + e.id + ': self-edge or empty mechanism');
    touched.add(a.id);
    touched.add(b.id);
    if (!e.time_lag) {
      adj.get(a.id)!.push(b.id);
      indegree.set(b.id, indegree.get(b.id)! + 1);
    }
    if (e.validation_status === 'untested' && !e.evidence)
      warnings.push('relationships/' + e.id + ': untested, evidence unspecified');
  }
  const order = [...indegree.keys()].filter((k) => indegree.get(k) === 0);
  for (const id of order)
    for (const next of adj.get(id)!) {
      const count = indegree.get(next)! - 1;
      indegree.set(next, count);
      if (!count) order.push(next);
    }
  check(
    order.length === objects.size,
    'relationships: within-period cycle at ' +
      [...indegree]
        .filter(([, n]) => n > 0)
        .map(([id]) => id)
        .join(','),
  );
  const financial = new Set(d.objectives.filter((n) => n.perspective_id === 'financial').map((n) => n.id));
  for (const n of order.reverse()) if (adj.get(n)!.some((v) => financial.has(v))) financial.add(n);
  for (const n of d.objectives) {
    const gaps = [];
    if (!d.kpis.some((k) => k.objective_id === n.id)) gaps.push('measure');
    if (
      !d.unit_contributions.some(
        (c) => c.objective_id === n.id && c.approval_status === 'approved' && c.is_accountable_owner,
      )
    )
      gaps.push('confirmed owner');
    if (!financial.has(n.id)) gaps.push('in-period financial outcome');
    if (!touched.has(n.id)) gaps.push('connections');
    if (gaps.length) warnings.push('objectives/' + n.id + ': missing ' + gaps.join(', '));
  }
  for (const k of d.kpis) {
    const gaps = (['baseline', 'actual_value', 'target'] as const).filter(
      (key) => k[key] == null && (key !== 'target' || !k.target_summary),
    );
    if (gaps.length) warnings.push('kpis/' + k.id + ': missing ' + gaps.join(', '));
  }
  const edges = new Map(d.relationships.map((e) => [e.id, e]));
  for (const p of d.value_paths) {
    check(
      p.objective_ids.length >= 2 && p.relationship_ids.length === p.objective_ids.length - 1,
      'value_paths/' + p.id + ': invalid length',
    );
    p.relationship_ids.forEach((eid, i) => {
      const e = edges.get(eid);
      check(
        e && e.source_id === p.objective_ids[i] && e.target_id === p.objective_ids[i + 1],
        'value_paths/' + p.id + ': incorrect edge ' + eid,
      );
    });
  }
  if (d.metadata.approval_status === 'approved') {
    check(
      !!d.metadata.approved_at && Number.isFinite(Date.parse(d.metadata.approved_at)),
      'metadata: approval date required',
    );
    check(
      !!d.metadata.published_at && Number.isFinite(Date.parse(d.metadata.published_at)),
      'metadata: explicit publication date required',
    );
    // Proposals cannot become visible to ordinary managers by changing the snapshot label.
    function approved(v: unknown, path: string) {
      if (!v || typeof v !== 'object') return;
      for (const [key, x] of Object.entries(v)) {
        if (key === 'approval_status') check(x === 'approved', path + ': record still requires approval');
        else approved(x, path + '/' + key);
      }
    }
    approved(d, 'snapshot');
  }
  if (errors.length) throw new Error(errors.join('\n'));
  return { snapshot: d, warnings };
}
