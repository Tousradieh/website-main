// The same decoders validate field types and project the fields permitted in Worker responses.
type Decoder<T> = (value: unknown, path: string) => T;
function invalid(path: string, expected: string): never {
  throw new Error(`${path}: expected ${expected}`);
}
const str: Decoder<string> = (v, p) => (typeof v === 'string' ? v : invalid(p, 'text'));
const num: Decoder<number> = (v, p) =>
  typeof v === 'number' && Number.isFinite(v) ? v : invalid(p, 'finite number');
const bool: Decoder<boolean> = (v, p) => (typeof v === 'boolean' ? v : invalid(p, 'boolean'));
const id: Decoder<string> = (v, p) =>
  typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(v) ? v : invalid(p, 'stable ID');
const choice =
  <const T extends string[]>(...options: T): Decoder<T[number]> =>
  (v, p) =>
    typeof v === 'string' && options.includes(v) ? v : invalid(p, options.join('/'));
const optional =
  <T>(read: Decoder<T>): Decoder<T | null> =>
  (v, p) =>
    v == null ? null : read(v, p);
const list =
  <T>(read: Decoder<T>): Decoder<T[]> =>
  (v, p) =>
    Array.isArray(v)
      ? v.map((item, i) => read(item, `${p}/${typeof item?.id === 'string' ? item.id : i}`))
      : invalid(p, 'array');
function object<T extends Record<string, Decoder<unknown>>>(
  fields: T,
): Decoder<{ [K in keyof T]: ReturnType<T[K]> }> {
  return (v, p) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) invalid(p, 'record');
    return Object.fromEntries(
      Object.entries(fields).map(([k, read]) => [k, read((v as Record<string, unknown>)[k], `${p}.${k}`)]),
    ) as { [K in keyof T]: ReturnType<T[K]> };
  };
}
const text = optional(str);
const ids = list(id);
const optionalIds: Decoder<string[]> = (v, p) => (v == null ? [] : ids(v, p));
const approval = choice('draft', 'unconfirmed', 'approved');
const source = object({ document_id: id, section: text, page: optional(num), table: optional(num), note: text });
const cited = {
  approval_status: approval,
  provenance: choice('report', 'report_normalized', 'supplemental_proposal', 'derived_proposal'),
  sources: list(source),
};
const named = { id, title: str };
const scoped = { customer_ids: optionalIds, product_ids: optionalIds };
const association = { objective_ids: ids, unit_ids: ids };
const cell = object({ product_id: id, customer_id: id });
const unit = object({ ...named, ...cited, structure_version: str });
const groups = list(object({ path_id: id, objective_ids: ids }));
// Archive collections are checked at import and never enter the Worker projection.
export const decodeArchive = object({
  value_chain: object({
    activities: list(object({ id })),
    main_activity_process_mapping: list(object({ process_ids: ids, value_proposition_ids: ids })),
    business_stream_comparison: list(object({})),
  }),
  source_tables: object({
    document_id: id,
    tables: list(object({ table_number: num, word_table_index: num, headers: list(str), rows: list(list(str)) })),
    unnumbered_callouts: list(object({ word_table_index: num, rows: list(list(str)) })),
  }),
  supporting_context: object({
    sites: list(object({})),
    success_factors_public: list(object({})),
    success_factors_private_partnership: list(object({})),
    competitors: list(object({})),
    competitive_comparison: list(object({})),
    value_chain_comparison: list(object({})),
    feedback_note: text,
  }),
  data_gaps: object({
    objectives_without_seed_kpi: ids,
    objectives_without_confirmed_owner: ids,
    baseline_available: bool,
    actual_values_available: bool,
    approval_available: bool,
  }),
});
export const decodeSnapshot = object({
  metadata: object({
    dataset_id: id,
    schema_version: choice('1.0.0'),
    dataset_version: id,
    approval_status: choice('draft', 'approved'),
    approved_at: text,
    published_at: text,
    sources: list(object({ id, filename: str })),
  }),
  strategy: object({
    statement: str,
    mission: text,
    vision: text,
    values: list(str),
    execution_horizon_years: optional(num),
    goal_scope_advantage: object({ هدف: text, دامنه: text, مزیت: text }),
    rationale: text,
    dominant_value_proposition: text,
    value_proposition_notes: text,
    approval_status: approval,
    focus: object({
      primary: list(cell),
      selective: list(cell),
      complementary: list(cell),
      out_of_focus_customer_ids: ids,
    }),
    business_streams: list(object({ ...named, ...scoped, description: str })),
  }),
  perspectives: list(object({ ...named, order: num, color_token: str })),
  products: list(
    object({
      ...named,
      ...cited,
      customer_ids: ids,
      value_proposition_ids: ids,
      customer_scope_text: text,
      reported_status: str,
      value_scope_text: text,
    }),
  ),
  customers: list(object({ ...named, ...cited, focus_status: str, need: text })),
  value_propositions: list(object({ ...named, ...cited, attribute: text })),
  business_scope: object({
    cells: list(
      object({ product_id: id, customer_id: id, current_text: text, focus_text: text, current_status: str }),
    ),
  }),
  themes: object({
    strategic_themes_status: str,
    strategic_themes: list(object({ ...named, objective_ids: optionalIds })),
    process_clusters: list(
      object({ ...named, ...cited, theme_title: str, process_ids: ids, strategic_role: text }),
    ),
  }),
  processes: list(
    object({
      ...named,
      ...cited,
      cluster_id: id,
      objective_ids: ids,
      value_proposition_ids: ids,
      value_mechanism: text,
    }),
  ),
  objectives: list(
    object({
      ...named,
      ...cited,
      perspective_id: id,
      management_visible: bool,
      management_parent_id: optional(id),
      description: text,
      strategic_role: text,
      customer_voice: text,
      customer_attribute: text,
      customer_ids: optionalIds,
      value_proposition_ids: optionalIds,
      cluster_id: optional(id),
      process_id: optional(id),
      proposal: optional(bool),
    }),
  ),
  relationships: list(
    object({
      id,
      ...cited,
      source_id: id,
      target_id: id,
      relationship_type: choice('horizontal', 'vertical', 'cross_layer_direct'),
      mechanism: str,
      conditions: text,
      evidence: text,
      customer_scope_ids: ids,
      product_scope_ids: optionalIds,
      scope_note: text,
      time_lag: optional(choice('next_period')),
      validation_status: choice('untested', 'tested', 'validated', 'rejected'),
      report_code: text,
      additional_context: list(object({ text: str, source })),
    }),
  ),
  value_paths: list(
    object({
      ...named,
      ...cited,
      ...scoped,
      description: text,
      note: text,
      objective_ids: ids,
      relationship_ids: ids,
    }),
  ),
  map_views: object({
    management: object({ title: str, objective_ids: ids, groups }),
    detailed: object({ title: str, objective_ids: ids }),
  }),
  units: object({
    proposed_units: list(unit),
    current_units: list(unit),
    notice: str,
    default_structure: choice('current', 'proposed'),
  }),
  unit_contributions: list(
    object({
      id,
      ...cited,
      unit_id: id,
      objective_id: id,
      role: str,
      is_accountable_owner: optional(bool),
      note: text,
    }),
  ),
  activities: list(object({ ...named, ...cited, ...association, description: text })),
  decision_rules: list(object({ ...named, ...cited, ...association, description: text })),
  initiatives: list(
    object({
      ...named,
      ...cited,
      objective_ids: ids,
      owner_unit_ids: ids,
      owner_text: text,
      kpi_ids: optionalIds,
      schedule: text,
      expected_decision: text,
    }),
  ),
  kpis: list(
    object({
      ...named,
      ...cited,
      objective_id: id,
      unit: text,
      direction: text,
      target: optional(
        object({
          operator: choice('gte', 'gt', 'lte', 'lt', 'eq'),
          value: num,
          approval_status: approval,
          origin: text,
          period: text,
        }),
      ),
      target_summary: text,
      reported_baseline: text,
      baseline: optional(num),
      actual_value: optional(num),
      actual_period: text,
      formula: text,
      frequency: text,
      data_source: text,
      responsible_unit_ids: ids,
      responsibility_status: str,
      definition_status: str,
      notes: text,
    }),
  ),
});
export type Snapshot = ReturnType<typeof decodeSnapshot>;
