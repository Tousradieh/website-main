import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Code } from './Common';
import type { Graph, Edge } from '@/lib/strategy/types';
import type { projectGraph } from '@/lib/strategy/graph';
export type Projection = ReturnType<typeof projectGraph>;
type Box = { x: number; y: number; w: number; h: number };
function routeEdge(a: Box, b: Box, index: number) {
  const offset = 11 + (index % 6) * 3;
  const ax = a.x + a.w / 2 + ((index % 3) - 1) * 6,
    bx = b.x + b.w / 2;
  const same = Math.abs(a.y - b.y) < 2,
    down = b.y > a.y + 2;
  const start = down ? a.y + a.h : a.y,
    end = same || down ? b.y : b.y + b.h;
  const y1 = start + (down ? offset : -offset),
    y2 = end + (same || down ? -offset : offset);
  const side = a.x + a.w + 7 + (index % 3) * 3;
  return {
    d: same ? `M${ax} ${start} V${y1} H${bx} V${end}` : `M${ax} ${start} V${y1} H${side} V${y2} H${bx} V${end}`,
    x: (ax + bx) / 2,
    y: same ? y1 : y2,
  };
}
export function EdgeList({ g, edges, open }: { g: Graph; edges: Edge[]; open: (id: string) => void }) {
  const names = new Map(g.objectives.map((n) => [n.id, n.title]));
  return edges.length ? (
    <ul className="st-relations">
      {edges.map((e) => (
        <li key={e.id}>
          <button onClick={() => open(e.id)}>
            <Code>
              {e.source_id} → {e.target_id}
            </Code>{' '}
            از {names.get(e.source_id)} به {names.get(e.target_id)}
            {e.time_lag && <strong> · دوره بعد</strong>}
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <p>رابطه‌ای با این انتخاب نمایش داده نمی‌شود.</p>
  );
}
export default function Diagram({
  g,
  model,
  selected,
  openNode,
  openEdge,
  zoom,
  viewport,
  stage,
}: {
  g: Graph;
  model: Projection;
  selected: string;
  openNode: (id: string) => void;
  openEdge: (id: string) => void;
  zoom: number;
  viewport: RefObject<HTMLDivElement | null>;
  stage: RefObject<HTMLDivElement | null>;
}) {
  const pointer = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [boxes, setBoxes] = useState<Map<string, Box>>(new Map());
  const lanes = useMemo(() => {
    const order = g.views.management.groups.flatMap((group) => group.objective_ids);
    const rank = new Map(order.map((id, i) => [id, i]));
    return g.perspectives.map((p) => ({
      ...p,
      nodes: g.objectives
        .filter((n) => n.perspective_id === p.id && model.visible.has(n.id))
        .sort(
          (a, b) =>
            (rank.get(a.id) ?? rank.get(a.management_parent_id ?? '') ?? Infinity) -
            (rank.get(b.id) ?? rank.get(b.management_parent_id ?? '') ?? Infinity),
        ),
    }));
  }, [g, model.visible]);
  const columns = Math.max(1, ...lanes.map((p) => p.nodes.length));
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () => setScale(Math.min(1, Math.max(0.78, el.clientWidth / (124 + columns * 164))));
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    measure();
    return () => obs.disconnect();
  }, [columns, viewport]);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      const next = new Map<string, Box>();
      el.querySelectorAll<HTMLButtonElement>('[data-objective]').forEach((n) =>
        next.set(n.dataset.objective!, { x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight }),
      );
      setBoxes(next);
    };
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    el.querySelectorAll('[data-objective]').forEach((n) => obs.observe(n));
    measure();
    return () => obs.disconnect();
  }, [lanes, stage]);
  const paths = model.edges
    .map((e, i) => {
      const a = boxes.get(e.source_id),
        b = boxes.get(e.target_id);
      return a && b ? { e, ...routeEdge(a, b, i) } : null;
    })
    .filter((p) => p !== null)
    .sort((a, b) => Number(model.highlightEdges.has(a.e.id)) - Number(model.highlightEdges.has(b.e.id)));
  return (
    <div
      ref={viewport}
      className="st-viewport"
      tabIndex={0}
      role="region"
      aria-label="نقشه قابل پیمایش"
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0 || (e.target as Element).closest('button,[data-edge]'))
          return;
        const el = e.currentTarget;
        pointer.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
        el.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const p = pointer.current;
        if (p) {
          e.currentTarget.scrollTo(p.left + p.x - e.clientX, p.top + p.y - e.clientY);
        }
      }}
      onLostPointerCapture={() => {
        pointer.current = null;
      }}
    >
      <div ref={stage} className="st-stage" style={{ width: 124 + columns * 164, zoom: zoom || scale }}>
        {lanes.map((l) => (
          <div key={l.id} className="st-lane" data-perspective={l.color_token}>
            <h4>{l.title}</h4>
            <div className="st-node-row" style={{ gridTemplateColumns: `repeat(${columns}, 144px)` }}>
              {l.nodes.map((n, i) => (
                <button
                  key={n.id}
                  data-objective={n.id}
                  data-selected={n.id === selected}
                  data-faint={model.focused && !model.highlightNodes.has(n.id)}
                  onClick={() => openNode(n.id)}
                  style={{ gridColumnStart: 1 + Math.floor(((i + 0.5) * columns) / l.nodes.length) }}
                >
                  <Code>{n.id}</Code>
                  {n.title}
                </button>
              ))}
            </div>
          </div>
        ))}
        <svg className="st-lines" aria-hidden="true">
          <defs>
            {['context', 'active', 'direct', 'incoming'].map((cls) => (
              <marker
                key={cls}
                id={'st-arrow-' + cls}
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path className={'st-fill-' + cls} d="M0 0 L8 4 L0 8 Z" />
              </marker>
            ))}
          </defs>
          {paths.map(({ e, d, x, y }) => {
            let cls = 'context';
            if (model.focused && model.highlightEdges.has(e.id)) {
              cls = 'active';
              if (model.direct.has(e.id)) cls = e.target_id === selected ? 'incoming' : 'direct';
            }
            return (
              <g key={e.id} data-edge={e.id} onClick={() => openEdge(e.id)}>
                <path
                  d={d}
                  className={'st-line st-line-' + cls}
                  strokeDasharray={e.time_lag ? '5 4' : undefined}
                  markerEnd={'url(#st-arrow-' + cls + ')'}
                />
                <path d={d} className="st-hit" />
                {e.time_lag && (
                  <text x={x} y={y - 3} textAnchor="middle">
                    دوره بعد
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
