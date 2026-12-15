import type { Snapshot } from '../../strategy/contract';

const named = ({ id, title }: { id: string; title: string }) => ({ id, title });
export function graphView(d: Snapshot) {
  const activeThemes = d.themes.strategic_themes_status === 'active' ? d.themes.strategic_themes : [];
  return {
    version: d.metadata.dataset_version,
    status: d.metadata.approval_status,
    perspectives: [...d.perspectives].sort((a, b) => a.order - b.order),
    objectives: d.objectives.map(
      ({ id, title, perspective_id, management_parent_id, cluster_id, customer_ids }) => ({
        id,
        title,
        perspective_id,
        management_parent_id,
        cluster_id,
        customer_ids,
      }),
    ),
    edges: d.relationships.map(
      ({ id, source_id, target_id, customer_scope_ids, product_scope_ids, time_lag }) => ({
        id,
        source_id,
        target_id,
        customer_scope_ids,
        product_scope_ids,
        time_lag,
      }),
    ),
    views: d.map_views,
    paths: d.value_paths.map(
      ({ id, title, description, note, product_ids, objective_ids, relationship_ids }) => ({
        id,
        title,
        description,
        note,
        product_ids,
        objective_ids,
        relationship_ids,
      }),
    ),
    streams: d.strategy.business_streams.map(({ product_ids, description }) => ({ product_ids, description })),
    products: d.products.map(({ id, title, reported_status, customer_scope_text }) => ({
      id,
      title,
      reported_status,
      customer_scope_text,
    })),
    customers: d.customers.map(named),
    clusters: d.themes.process_clusters.map(named),
    themes: activeThemes,
    units: [
      ...d.units.proposed_units.map((u) => ({ ...named(u), structure: 'proposed' as const })),
      ...d.units.current_units.map((u) => ({ ...named(u), structure: 'current' as const })),
    ],
    defaultStructure: d.units.default_structure,
    unitNotice: d.units.notice,
    contributions: d.unit_contributions.map(({ unit_id, objective_id }) => ({ unit_id, objective_id })),
  };
}
export function overviewView(d: Snapshot) {
  return {
    strategy: d.strategy,
    cells: d.business_scope.cells,
    clusters: d.themes.process_clusters.map(({ id, title, theme_title, strategic_role }) => ({
      id,
      title,
      theme_title,
      strategic_role,
    })),
    propositions: d.value_propositions.map(named),
    initiatives: d.initiatives.map(({ id, title, schedule, owner_text, kpi_ids, expected_decision }) => ({
      id,
      title,
      schedule,
      owner_text,
      kpi_ids,
      expected_decision,
    })),
  };
}
function citations(d: Snapshot, sources: Snapshot['objectives'][number]['sources']) {
  return sources.map(({ document_id, ...ref }) => ({
    ...ref,
    document: d.metadata.sources.find((s) => s.id === document_id)?.filename ?? document_id,
  }));
}
export function objectiveView(d: Snapshot, id: string) {
  const n = d.objectives.find((r) => r.id === id);
  if (!n) return null;
  const linked = (r: { objective_ids: string[] }) => r.objective_ids.includes(id);
  return {
    ...n,
    sources: citations(d, n.sources),
    process: d.processes.find((p) => p.id === n.process_id)?.title,
    propositions: d.value_propositions.filter((p) => n.value_proposition_ids.includes(p.id)).map(named),
    assignments: d.unit_contributions
      .filter((c) => c.objective_id === id)
      .map(({ unit_id, is_accountable_owner, approval_status, note }) => ({
        unit_id,
        is_accountable_owner,
        approval_status,
        note,
      })),
    activities: d.activities.filter(linked).map(named),
    initiatives: d.initiatives.filter(linked).map(named),
    rules: d.decision_rules.filter(linked).map(({ id, title, description }) => ({ id, title, description })),
    kpis: d.kpis.filter((k) => k.objective_id === id).map((k) => ({ ...k, sources: citations(d, k.sources) })),
  };
}
export function edgeView(d: Snapshot, id: string) {
  const e = d.relationships.find((r) => r.id === id);
  return e
    ? {
        ...e,
        sources: citations(d, e.sources),
        additional_context: e.additional_context.map((c) => ({
          text: c.text,
          sources: citations(d, [c.source]),
        })),
      }
    : null;
}
export function unitView(d: Snapshot, id: string) {
  const unit = [...d.units.proposed_units, ...d.units.current_units].find((r) => r.id === id);
  if (!unit) return null;
  const linked = (r: { unit_ids: string[] }) => r.unit_ids.includes(id);
  const objectives = new Set(d.unit_contributions.filter((c) => c.unit_id === id).map((c) => c.objective_id));
  return {
    ...unit,
    sources: citations(d, unit.sources),
    assignments: d.unit_contributions
      .filter((c) => c.unit_id === id)
      .map(({ objective_id, is_accountable_owner, approval_status, note }) => ({
        objective_id,
        is_accountable_owner,
        approval_status,
        note,
      })),
    activities: d.activities
      .filter(linked)
      .map(({ id, title, description, objective_ids, unit_ids, approval_status }) => ({
        id,
        title,
        description,
        objective_ids,
        unit_ids,
        approval_status,
      })),
    rules: d.decision_rules
      .filter((r) => linked(r) || r.objective_ids.some((n) => objectives.has(n)))
      .map((r) => ({ id: r.id, title: r.title, description: r.description, unitLinked: linked(r) })),
  };
}
