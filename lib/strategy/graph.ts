import type { Edge, Graph } from './types';

export type Focus = 'all' | 'out' | 'in';
export type Filters = Partial<Record<'path' | 'cluster' | 'theme' | 'customer' | 'product' | 'unit', string>>;
export function neighborhood(edges: Edge[], start: string, focus: Focus) {
  const adjacency = new Map<string, Edge[]>();
  for (const e of edges) {
    if (e.time_lag) continue;
    const keys = focus === 'all' ? [e.source_id, e.target_id] : [focus === 'out' ? e.source_id : e.target_id];
    for (const id of keys) {
      if (!adjacency.has(id)) adjacency.set(id, []);
      adjacency.get(id)!.push(e);
    }
  }
  const nodes = new Set([start]),
    links = new Set<string>(),
    direct = new Set<string>();
  const queue = [start];
  for (const id of queue)
    for (const e of adjacency.get(id) ?? []) {
      const next = e.source_id === id ? e.target_id : e.source_id;
      links.add(e.id);
      if (id === start) direct.add(e.id);
      if (!nodes.has(next)) {
        nodes.add(next);
        if (focus !== 'all') queue.push(next);
      }
    }
  return { nodes, links, direct };
}
export function projectGraph(
  g: Graph,
  filters: Filters,
  start: string,
  focus: Focus,
  detailed: boolean,
  delayed: boolean,
  selectedEdge = '',
) {
  const { path, customer, product, cluster, theme, unit } = filters;
  const story = g.paths.find((p) => p.id === path);
  const themeNodes = g.themes.find((t) => t.id === theme)?.objective_ids;
  const unitNodes = new Set(g.contributions.filter((c) => c.unit_id === unit).map((c) => c.objective_id));
  const member = (id: string) => {
    const node = byId.get(id);
    return (
      (!unit || unitNodes.has(id)) &&
      (!cluster || node?.cluster_id === cluster) &&
      (!theme || themeNodes?.includes(id))
    );
  };
  const byId = new Map(g.objectives.map((n) => [n.id, n]));
  const scoped = g.edges.filter(
    (e) =>
      (!path || story?.relationship_ids.includes(e.id)) &&
      (!customer || e.customer_scope_ids.includes(customer)) &&
      (!product || e.product_scope_ids.includes(product)) &&
      (!e.time_lag || delayed || e.id === selectedEdge),
  );
  const scopedEnds = new Set(scoped.flatMap((e) => [e.source_id, e.target_id]));
  const matching = new Set(
    g.objectives
      .filter(
        (n) =>
          member(n.id) &&
          (!path || story?.objective_ids.includes(n.id)) &&
          (!customer || n.customer_ids.includes(customer) || scopedEnds.has(n.id)) &&
          (!product || scopedEnds.has(n.id)),
      )
      .map((n) => n.id),
  );
  const restricted = !!(unit || cluster || theme);
  const eligible = scoped.filter((e) => !restricted || (matching.has(e.source_id) && matching.has(e.target_id)));
  const explored = start ? neighborhood(eligible, start, focus) : null;
  const selected = g.edges.find((e) => e.id === selectedEdge);
  const highlightNodes = selected
    ? new Set([selected.source_id, selected.target_id])
    : explored
      ? new Set([...explored.nodes].filter((n) => matching.has(n)))
      : matching;
  const highlightEdges = selected
    ? new Set([selected.id])
    : (explored?.links ?? new Set(eligible.map((e) => e.id)));
  const focused = !!(start || selected || Object.values(filters).some(Boolean));
  const visible = new Set(detailed ? g.views.detailed.objective_ids : g.views.management.objective_ids);
  if (focused) for (const n of highlightNodes) visible.add(n);
  if (start && byId.has(start)) visible.add(start);
  return {
    visible,
    highlightNodes,
    highlightEdges,
    direct: explored?.direct ?? new Set<string>(),
    focused,
    edges: g.edges.filter(
      (e) =>
        visible.has(e.source_id) && visible.has(e.target_id) && (!e.time_lag || delayed || e.id === selectedEdge),
    ),
  };
}
