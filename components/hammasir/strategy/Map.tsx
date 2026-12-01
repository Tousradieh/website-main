import { useEffect, useMemo, useRef, useState } from 'react';
import { Expand, Maximize, Minus, Plus, RotateCcw, Search } from 'lucide-react';
import type { VersionedGraph as Graph } from '@/lib/strategy/types';
import { projectGraph, type Filters, type Focus } from '@/lib/strategy/graph';
import { Code, Empty, digits, type Access } from './Common';
import Detail from './Detail';
import Diagram, { EdgeList } from './Diagram';
import type { Route } from './navigation';

function Filter({
  label,
  rows,
  value,
  change,
}: {
  label: string;
  rows: { id: string; title: string }[];
  value: string;
  change: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        <option value="">همه</option>
        {rows.map((r) => (
          <option key={r.id} value={r.id}>
            {r.title}
          </option>
        ))}
      </select>
    </label>
  );
}
export default function StrategyMap({ g, route, access }: { g: Graph; route: Route; access: Access }) {
  const [query, setQuery] = useState(''),
    [zoom, setZoom] = useState(0),
    [full, setFull] = useState(false),
    [fallback, setFallback] = useState(false);
  const host = useRef<HTMLDivElement>(null),
    viewport = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null),
    fullButton = useRef<HTMLButtonElement>(null);
  const get = (k: string) => route.params.get(k) ?? '';
  const start = get('objective'),
    edge = get('edge'),
    detail = get('detail');
  const focus: Focus = get('focus') === 'in' ? 'in' : get('focus') === 'out' ? 'out' : 'all';
  const detailed = get('projection') === 'detailed',
    delayed = get('delay') === 'on';
  const key = route.params.toString();
  const filters = useMemo(() => {
    const p = new URLSearchParams(key);
    return Object.fromEntries(
      ['path', 'customer', 'product', 'cluster', 'theme', 'unit'].map((k) => [k, p.get(k) ?? '']),
    ) as Filters;
  }, [key]);
  const model = useMemo(
    () => projectGraph(g, filters, start, focus, detailed, delayed, edge),
    [g, filters, start, focus, detailed, delayed, edge],
  );
  const selectedNode = g.objectives.find((n) => n.id === start);
  const story = g.paths.find((p) => p.id === filters.path);
  const product = g.products.find((p) => p.id === filters.product);
  const openNode = (id: string) => {
    setQuery('');
    route.update({ objective: id, edge: '', detail: 'objective' });
  };
  const openEdge = (id: string) => route.update({ edge: id, objective: '', detail: 'edge' });
  const [mode, setMode] = useState<'diagram' | 'list' | null>(null);
  const matches = g.objectives.filter((n) =>
    (n.id + ' ' + n.title).toLocaleLowerCase('fa').includes(query.trim().toLocaleLowerCase('fa')),
  );
  const filtered = Object.values(filters).some(Boolean);
  const shownEdges = model.edges.filter((e) => !model.focused || model.highlightEdges.has(e.id));
  const clear = () => {
    setQuery('');
    route.update(Object.fromEntries([...route.params.keys()].map((k) => [k, ''])));
    setZoom(0);
  };
  const currentZoom = () => Number(getComputedStyle(stage.current!).zoom) || 1;
  const fit = () => {
    if (viewport.current && stage.current)
      setZoom(
        Math.min(
          1.6,
          viewport.current.clientWidth / (stage.current.offsetWidth || 1),
          viewport.current.clientHeight / (stage.current.offsetHeight || 1),
        ),
      );
  };
  useEffect(() => {
    const handler = () => {
      setFull(Boolean(document.fullscreenElement));
      if (!document.fullscreenElement) fullButton.current?.focus();
    };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);
  useEffect(() => {
    if (!fallback && !full) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.st-drawer[open]')) return;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      setFallback(false);
      fullButton.current?.focus();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [full, fallback]);
  const toggleFull = async () => {
    if (fallback) {
      setFallback(false);
      fullButton.current?.focus();
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    try {
      if (!host.current?.requestFullscreen) setFallback(true);
      else await host.current.requestFullscreen();
    } catch {
      setFallback(true);
    }
  };
  return (
    <div ref={host} className={'st-map' + (fallback ? ' st-full' : '')} data-mode={mode ?? 'auto'}>
      <div className="st-tools st-primary-tools">
        <label className="st-search">
          <span>
            <Search size={16} /> جستجوی هدف
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="عنوان یا کد هدف"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches.length === 1) openNode(matches[0].id);
            }}
          />
        </label>
        <label>
          نمای نقشه
          <select
            value={detailed ? 'detailed' : 'management'}
            onChange={(e) => route.update({ projection: e.target.value })}
          >
            <option value="management">{g.views.management.title}</option>
            <option value="detailed">{g.views.detailed.title}</option>
          </select>
        </label>
        <label>
          تمرکز
          <select value={focus} onChange={(e) => route.update({ focus: e.target.value })}>
            <option value="all">همه روابط</option>
            <option value="out">مسیر اثرگذاری</option>
            <option value="in">پیش‌نیازها</option>
          </select>
        </label>
        <button onClick={clear}>
          <RotateCcw size={15} /> بازنشانی
        </button>
        <button ref={fullButton} onClick={toggleFull}>
          <Expand size={16} />
          {full || fallback ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
        </button>
      </div>
      {query.trim() && (
        <div className="st-results" aria-label="نتایج جستجو">
          {matches.length ? (
            matches.map((n) => (
              <button key={n.id} onClick={() => openNode(n.id)}>
                <Code>{n.id}</Code> {n.title}
              </button>
            ))
          ) : (
            <Empty>هدفی پیدا نشد.</Empty>
          )}
        </div>
      )}
      <details className="st-filter">
        <summary>نمایش بر اساس {filtered && '· فیلتر فعال'}</summary>
        <div className="st-tools">
          {(
            [
              ['path', 'مسیر خلق ارزش', g.paths],
              ['cluster', 'خوشه فرایندی', g.clusters],
              ['customer', 'بخش مشتری', g.customers],
              ['product', 'گروه محصول', g.products],
              [
                'unit',
                'مشارکت واحد',
                g.units.map((u) => ({
                  ...u,
                  title: u.title + (u.structure === 'proposed' ? ' (پیشنهادی)' : ' (فعلی)'),
                })),
              ],
            ] as const
          ).map(([k, label, rows]) => (
            <Filter
              key={k}
              label={label}
              rows={rows}
              value={get(k)}
              change={(v) => route.update({ [k]: v, edge: '', detail: '' })}
            />
          ))}
          {g.themes.length ? (
            <Filter
              label="تم استراتژیک"
              rows={g.themes}
              value={get('theme')}
              change={(v) => route.update({ theme: v })}
            />
          ) : (
            <p>تم استراتژیک · هنوز تعریف نشده</p>
          )}
          <label>
            <input
              type="checkbox"
              checked={delayed}
              onChange={(e) => route.update({ delay: e.target.checked ? 'on' : '' })}
            />{' '}
            نمایش بازخورد دوره بعد
          </label>
        </div>
      </details>
      {filtered && (
        <div className="st-note" role="status">
          {story && (
            <p>
              <strong>{story.title}</strong> · {story.description} {story.note}
            </p>
          )}
          {product && (
            <p>
              {product.title} · {product.reported_status} · {product.customer_scope_text}
            </p>
          )}
          {(filters.customer || filters.product) && (
            <p>فقط پیوندهای دارای دامنه صریح برجسته‌اند. سایر پیوندها زمینه مشترک یا نامشخص دارند.</p>
          )}
          {product &&
            g.streams
              .filter((s) => s.product_ids.includes(product.id))
              .map((s, i) => <p key={i}>{s.description}</p>)}
          {product && g.paths.length > 0 && <ProductPaths graph={g} product={product.id} route={route} />}
          {restrictedLabel(filters, g)}
          {!model.highlightNodes.size && <Empty />}
          <button onClick={() => route.update(Object.fromEntries(Object.keys(filters).map((k) => [k, ''])))}>
            پاک کردن فیلترها
          </button>
        </div>
      )}
      {((start && !selectedNode) || (edge && !g.edges.some((e) => e.id === edge))) && (
        <p role="status">شناسه درخواست‌شده پیدا نشد.</p>
      )}
      {selectedNode && (
        <p className="st-note">
          <Code>{start}</Code> {selectedNode.title} ·{' '}
          {focus === 'all'
            ? 'روابط مستقیم ورودی و خروجی'
            : focus === 'out'
              ? 'اثرهای مستقیم و چندمرحله‌ای'
              : 'پیش‌نیازهای مستقیم و چندمرحله‌ای'}{' '}
          <button onClick={() => openNode(start)}>جزئیات هدف</button>
        </p>
      )}
      <div className="st-mapbar">
        <small>
          {digits(model.visible.size)} از {digits(g.objectives.length)} هدف
        </small>
        <div className="st-tools">
          <button aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
            فهرست
          </button>
          <button aria-pressed={mode === 'diagram'} onClick={() => setMode('diagram')}>
            نمودار
          </button>
          <button
            className="st-zoom"
            aria-label="بزرگ‌نمایی"
            onClick={() => setZoom(Math.min(2, currentZoom() + 0.15))}
          >
            <Plus size={16} />
          </button>
          <button
            className="st-zoom"
            aria-label="کوچک‌نمایی"
            onClick={() => setZoom(Math.max(0.15, currentZoom() - 0.15))}
          >
            <Minus size={16} />
          </button>
          <button className="st-zoom" onClick={fit}>
            <Maximize size={15} /> جا دادن نقشه
          </button>
        </div>
      </div>
      <Diagram
        g={g}
        model={model}
        selected={start}
        openNode={openNode}
        openEdge={openEdge}
        zoom={zoom}
        viewport={viewport}
        stage={stage}
      />
      <div className="st-list-view">
        {g.perspectives.map((p) => (
          <section key={p.id} data-perspective={p.color_token}>
            <h4>{p.title}</h4>
            <div className="st-links">
              {g.objectives
                .filter((n) => n.perspective_id === p.id && model.visible.has(n.id))
                .map((n) => (
                  <button
                    key={n.id}
                    aria-pressed={n.id === start}
                    data-faint={model.focused && !model.highlightNodes.has(n.id)}
                    onClick={() => openNode(n.id)}
                  >
                    <Code>{n.id}</Code> {n.title}
                  </button>
                ))}
            </div>
          </section>
        ))}
      </div>
      <p className="st-caption">
        پیکان از علت به اثر است. روابط، فرضیه‌های قابل آزمون‌اند.{' '}
        {start &&
          'خط ضخیم پیوند مستقیم و خط باریک ادامه مسیر است. پیکان ورودی به هدف انتخاب‌شده می‌رسد و پیکان خروجی از آن آغاز می‌شود.'}
      </p>
      {story && (
        <details>
          <summary>ترتیب مسیر و سازوکار هر گام</summary>
          <ol>
            {story.relationship_ids
              .filter((id) => model.highlightEdges.has(id))
              .map((id) => {
                const e = g.edges.find((r) => r.id === id)!;
                return (
                  <li key={id}>
                    <button onClick={() => openEdge(id)}>
                      <Code>
                        {e.source_id} → {e.target_id}
                      </Code>{' '}
                      مشاهده سازوکار
                    </button>
                  </li>
                );
              })}
          </ol>
        </details>
      )}
      <details>
        <summary>فهرست روابط نمایش‌داده‌شده ({digits(shownEdges.length)})</summary>
        <EdgeList g={g} edges={shownEdges} open={openEdge} />
      </details>
      {detail === 'objective' && start && (
        <Detail g={g} route={route} access={access} kind="objective" id={start} />
      )}
      {detail === 'edge' && edge && <Detail g={g} route={route} access={access} kind="edge" id={edge} />}
    </div>
  );
}
function restrictedLabel(f: Filters, g: Graph) {
  const rows = [
    g.customers.find((r) => r.id === f.customer),
    g.clusters.find((r) => r.id === f.cluster),
    g.units.find((r) => r.id === f.unit),
    g.themes.find((r) => r.id === f.theme),
  ];
  const labels = rows.filter((r) => r != null).map((r) => r.title);
  return labels.length ? <p>{labels.join(' · ')}</p> : null;
}
function ProductPaths({ graph: g, product, route }: { graph: Graph; product: string; route: Route }) {
  const paths = g.paths.filter((p) => p.product_ids.includes(product));
  return paths.length ? (
    <p>
      مسیرهای منتخب مرتبط ·{' '}
      {paths.map((p) => (
        <button key={p.id} onClick={() => route.update({ path: p.id, product: '', customer: '' })}>
          {p.title}
        </button>
      ))}
    </p>
  ) : null;
}
