import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { VersionedGraph as Graph, ObjectiveDetail, EdgeDetail } from '@/lib/strategy/types';
import {
  Code,
  Empty,
  Fields,
  Load,
  Sources,
  detailPath,
  digits,
  missing,
  statusLabel,
  type Access,
} from './Common';
import { strategyHref, type Route } from './navigation';

const words: Record<string, string> = {
  percent: 'درصد',
  currency: 'مبلغ پولی',
  currency_per_ton: 'مبلغ به ازای هر تن',
  day: 'روز',
  ratio: 'نسبت',
  increase: 'افزایش',
  decrease: 'کاهش',
  monthly: 'ماهانه',
  weekly: 'هفتگی',
  annual_comparison: 'مقایسه سالانه',
  annual_with_quarterly_monitoring: 'سالانه با پایش فصلی',
  year_over_year: 'سال‌به‌سال',
  partial: 'تعریف ناقص',
  proposed_definition: 'تعریف پیشنهادی',
  report_definition: 'تعریف گزارش',
  report: 'گزارش مبنا',
  report_normalized: 'استخراج از گزارش',
  supplemental_proposal: 'پیشنهاد سند تکمیلی',
  derived_proposal: 'نگاشت پیشنهادی',
  tested: 'آزموده‌شده',
  validated: 'تأییدشده',
  rejected: 'ردشده',
  horizontal: 'هم‌منظر',
  vertical: 'بین دو منظر مجاور',
  cross_layer_direct: 'مستقیم بین منظرهای غیرمجاور',
};
const term = (v: string | null) => (v ? (words[v] ?? v) : missing);
const measure = (v: number | null) => (v === null ? 'داده موجود نیست' : digits(v));
const owner = (a: ObjectiveDetail['assignments'][number]) =>
  a.is_accountable_owner && a.approval_status === 'approved';
function ObjectiveBody({ g, d, route }: { g: Graph; d: ObjectiveDetail; route: Route }) {
  const name = (unit: string) => g.units.find((u) => u.id === unit)?.title ?? unit;
  const title = (id: string) => g.objectives.find((n) => n.id === id)?.title ?? id;
  const hidden = g.objectives.filter((n) => n.management_parent_id === d.id);
  const owners = d.assignments.filter(owner);
  return (
    <>
      <h3 id="st-detail-title">
        <Code>{d.id}</Code> {d.title}
      </h3>
      <small>
        {g.perspectives.find((p) => p.id === d.perspective_id)?.title} · {statusLabel(d.approval_status)} ·{' '}
        {term(d.provenance)} {d.proposal && '· هدف پیشنهادی'}
      </small>
      <p>{d.description ?? missing}</p>
      {d.strategic_role && <p>{d.strategic_role}</p>}
      <p>
        {owners.length
          ? 'مسئول اصلی · ' + owners.map((a) => name(a.unit_id)).join('، ')
          : 'مسئول اصلی هنوز تعیین نشده'}
      </p>
      <div className="st-tools">
        {[
          ['out', 'مسیر اثرگذاری'],
          ['in', 'پیش‌نیازها'],
        ].map(([focus, label]) => (
          <button key={focus} onClick={() => route.update({ focus, detail: '' })}>
            {label} در نقشه
          </button>
        ))}
      </div>
      {hidden.length > 0 && (
        <section>
          <h4>اهداف تفصیلی مرتبط</h4>
          <div className="st-links">
            {hidden.map((n) => (
              <button key={n.id} onClick={() => route.update({ objective: n.id, detail: 'objective' })}>
                <Code>{n.id}</Code> {n.title}
              </button>
            ))}
          </div>
        </section>
      )}
      <details>
        <summary>مشتری، ارزش و فرایند</summary>
        <Fields
          entries={[
            ['زبان مشتری', d.customer_voice],
            ['ویژگی ارزش', d.customer_attribute],
            ['ارزش پیشنهادی', d.propositions.map((p) => p.title).join('، ') || missing],
            [
              'دامنه مشتری',
              g.customers
                .filter((c) => d.customer_ids.includes(c.id))
                .map((c) => c.title)
                .join('، ') || 'مشترک / مشخص نشده',
            ],
            ['فرایند', d.process],
            ['خوشه', g.clusters.find((c) => c.id === d.cluster_id)?.title],
          ]}
        />
      </details>
      <details>
        <summary>روابط مستقیم ورودی و خروجی</summary>
        {(['in', 'out'] as const).map((direction) => {
          const edges = g.edges.filter((e) => (direction === 'in' ? e.target_id : e.source_id) === d.id);
          return (
            <section key={direction}>
              <h4>{direction === 'in' ? 'پیش‌نیاز مستقیم' : 'اثر مستقیم'}</h4>
              {edges.length ? (
                <div className="st-links">
                  {edges.map((e) => (
                    <button
                      key={e.id}
                      onClick={() => route.update({ edge: e.id, objective: '', detail: 'edge' })}
                    >
                      <Code>{e.id}</Code> از {title(e.source_id)} به {title(e.target_id)}{' '}
                      {e.time_lag && '· دوره بعد'}
                    </button>
                  ))}
                </div>
              ) : (
                <Empty />
              )}
            </section>
          );
        })}
      </details>
      <details>
        <summary>واحدها، فعالیت‌ها و ابتکارها</summary>
        <h4>واحدهای مشارکت‌کننده</h4>
        {d.assignments.length ? (
          d.assignments.map((a) => (
            <p key={a.unit_id}>
              <a href={strategyHref('unit', { unit: a.unit_id })}>{name(a.unit_id)}</a> ·{' '}
              {owner(a) ? 'مسئول اصلی مصوب' : statusLabel(a.approval_status)} {a.note}
            </p>
          ))
        ) : (
          <Empty />
        )}
        {(
          [
            ['فعالیت‌ها', d.activities],
            ['ابتکارها', d.initiatives],
          ] as const
        ).map(([label, rows]) => (
          <section key={label}>
            <h4>{label}</h4>
            {rows.length ? (
              <ul>
                {rows.map((r) => (
                  <li key={r.id}>{r.title}</li>
                ))}
              </ul>
            ) : (
              <Empty />
            )}
          </section>
        ))}
      </details>
      <details>
        <summary>سنجه‌ها ({digits(d.kpis.length)})</summary>
        {d.kpis.length ? (
          d.kpis.map((k) => (
            <details key={k.id}>
              <summary>{k.title}</summary>
              <Fields
                entries={[
                  ['تعریف', k.formula],
                  ['وضعیت تعریف', term(k.definition_status)],
                  ['واحد', term(k.unit)],
                  ['جهت', term(k.direction)],
                  [
                    'مقدار هدف',
                    k.target ? (
                      <>
                        {
                          {
                            gte: 'حداقل',
                            gt: 'بیش از',
                            lt: 'کمتر از',
                            lte: 'حداکثر',
                            eq: k.target.origin === 'consolidated_scorecard' ? 'برابر با' : 'مقدار مرجع',
                          }[k.target.operator]
                        }{' '}
                        {digits(k.target.value)} {k.unit && term(k.unit)} ·{' '}
                        {statusLabel(k.target.approval_status)}
                        {k.target.origin === 'prior_document_target_repeated_in_report' &&
                          ' (هدف تاریخی نقل‌شده در گزارش)'}
                      </>
                    ) : (
                      (k.target_summary ?? missing)
                    ),
                  ],
                  ...(k.target_summary && !k.target
                    ? []
                    : [['دوره هدف', term(k.target?.period ?? null)] as const]),
                  ...(k.reported_baseline ? [['وضع موجود طبق گزارش', k.reported_baseline] as const] : []),
                  ['خط مبنا', measure(k.baseline)],
                  ['مقدار واقعی', measure(k.actual_value)],
                  ['دوره عملکرد', k.actual_period],
                  ['تناوب', term(k.frequency)],
                  ['منبع داده', k.data_source],
                  ['واحدهای مرتبط', k.responsible_unit_ids.map(name).join('، ') || missing],
                  ['وضعیت مسئولیت', statusLabel(k.responsibility_status)],
                  ['توضیحات', k.notes],
                ]}
              />
              <Sources items={k.sources} />
            </details>
          ))
        ) : (
          <Empty />
        )}
      </details>
      <details>
        <summary>قواعد تصمیم‌گیری</summary>
        {d.rules.length ? (
          d.rules.map((r) => (
            <article key={r.id}>
              <h4>{r.title}</h4>
              <p>{r.description}</p>
            </article>
          ))
        ) : (
          <Empty />
        )}
      </details>
      <Sources items={d.sources} />
    </>
  );
}
function EdgeBody({ g, d }: { g: Graph; d: EdgeDetail }) {
  const title = (id: string) => g.objectives.find((n) => n.id === id)?.title ?? id;
  return (
    <>
      <h3 id="st-detail-title">
        از {title(d.source_id)} به {title(d.target_id)}
      </h3>
      <Code>
        {d.source_id} → {d.target_id}
      </Code>
      <p>
        <strong>{d.validation_status === 'untested' ? 'فرضیه نیازمند آزمون' : term(d.validation_status)}</strong>{' '}
        · {statusLabel(d.approval_status)}
      </p>
      <h4>سازوکار اثر</h4>
      <p>{d.mechanism}</p>
      <Fields
        entries={[
          ['کد گزارش', d.report_code ? <Code>{d.report_code}</Code> : 'کد جداگانه ثبت نشده'],
          ['نوع رابطه', term(d.relationship_type)],
          ['وقفه زمانی', d.time_lag ? 'دوره بعد' : 'وقفه جداگانه ثبت نشده'],
          ['شرط جداگانه', d.conditions ?? 'شرط جداگانه ثبت نشده؛ قیود متن سازوکار را ببینید.'],
          ['شواهد لازم برای آزمون', d.evidence],
          [
            'دامنه مشتری',
            g.customers
              .filter((c) => d.customer_scope_ids.includes(c.id))
              .map((c) => c.title)
              .join('، ') || 'مشترک / مشخص نشده',
          ],
          [
            'دامنه محصول',
            g.products
              .filter((p) => d.product_scope_ids.includes(p.id))
              .map((p) => p.title)
              .join('، ') || 'مشترک / مشخص نشده',
          ],
          ['توضیح دامنه', d.scope_note],
          ['منشأ رابطه', term(d.provenance)],
        ]}
      />
      {d.additional_context.map((c, i) => (
        <article key={i}>
          <p>{c.text}</p>
          <Sources items={c.sources} />
        </article>
      ))}
      <Sources items={d.sources} />
    </>
  );
}
export default function Detail({
  g,
  route,
  access,
  kind,
  id,
}: {
  g: Graph;
  route: Route;
  access: Access;
  kind: 'edge' | 'objective';
  id: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.showModal();
    return () => {
      el.close();
      trigger?.focus({ preventScroll: true });
    };
  }, []);
  const close = () => route.update({ detail: '' }, true);
  const path = detailPath(kind, id, g.revision);
  return (
    <dialog
      ref={dialog}
      className="st-drawer"
      aria-label={kind === 'edge' ? 'جزئیات رابطه' : 'جزئیات هدف'}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (
          e.target === e.currentTarget &&
          (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        )
          close();
      }}
    >
      <button className="st-close" aria-label="بستن جزئیات" onClick={close}>
        <X size={18} />
      </button>
      {kind === 'edge' ? (
        <Load<{ detail: EdgeDetail }> path={path} access={access}>
          {({ detail }) => <EdgeBody g={g} d={detail} />}
        </Load>
      ) : (
        <Load<{ detail: ObjectiveDetail }> path={path} access={access}>
          {({ detail }) => <ObjectiveBody g={g} d={detail} route={route} />}
        </Load>
      )}
    </dialog>
  );
}
