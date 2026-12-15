import type { VersionedGraph as Graph, Overview as OverviewData } from '@/lib/strategy/types';
import { Code, Empty, Fields, Load, detailPath, digits, type Access } from './Common';
import { strategyHref } from './navigation';

export default function Overview({ graph: g, access }: { graph: Graph; access: Access }) {
  return (
    <Load<{ overview: OverviewData }> path={detailPath('overview', '', g.revision)} access={access}>
      {({ overview: o }) => {
        const s = o.strategy;
        return (
          <div className="st-stack">
            <section className="st-statement">
              <h3>بیانیه استراتژی</h3>
              <p>{s.statement}</p>
              {s.execution_horizon_years != null && (
                <small>افق اجرا · {digits(s.execution_horizon_years)} سال</small>
              )}
            </section>
            <section>
              <h3>تمرکز کسب‌وکار</h3>
              <div className="st-cards">
                {s.business_streams.map((b) => (
                  <article key={b.id}>
                    <h4>{b.title}</h4>
                    <p>{b.description}</p>
                  </article>
                ))}
              </div>
              <details>
                <summary>مأموریت، چشم‌انداز و منطق انتخاب</summary>
                <Fields
                  entries={[
                    ['مأموریت', s.mission],
                    ['چشم‌انداز', s.vision],
                    ['ارزش‌ها', s.values.join('، ')],
                    ...(Object.entries(s.goal_scope_advantage) as [string, string][]),
                    ['منطق انتخاب', s.rationale],
                  ]}
                />
                {g.status === 'draft' && <p>اعداد نقل‌شده در هدف، نیازمند تأیید مدیریت‌اند.</p>}
              </details>
            </section>
            <section>
              <h3>ارزش پیشنهادی برای مشتری</h3>
              <strong>{s.dominant_value_proposition}</strong>
              <p>{s.value_proposition_notes}</p>
              <details>
                <summary>ارزش‌ها و گستره محصول و بازار</summary>
                <p>{o.propositions.map((p) => p.title).join('، ')}</p>
                <p>
                  در هر خانه، سطر اول فعالیت گزارش‌شده و سطر دوم تمرکز استراتژیک است. مصرف داخلی مصالح و ناوگان در
                  فروش بیرونی محاسبه نمی‌شود.
                </p>
                <div className="st-table-wrap" tabIndex={0} role="region" aria-label="ماتریس محصول و بازار">
                  <table>
                    <thead>
                      <tr>
                        <th>محصول / بازار</th>
                        {g.customers.map((c) => (
                          <th scope="col" key={c.id}>
                            <Code>{c.id}</Code> {c.title}
                            {s.focus.out_of_focus_customer_ids.includes(c.id) && <small>خارج از تمرکز</small>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {g.products.map((p) => (
                        <tr key={p.id}>
                          <th scope="row">
                            <Code>{p.id}</Code> {p.title}
                            <small>{p.reported_status}</small>
                          </th>
                          {g.customers.map((c) => {
                            const cell = o.cells.find((v) => v.product_id === p.id && v.customer_id === c.id);
                            return (
                              <td key={c.id}>
                                {cell?.current_status === 'unverified'
                                  ? '؟ ' + (cell.current_text ?? '')
                                  : (cell?.current_text ?? '؟')}
                                <small>{cell?.focus_text ?? '؟'}</small>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </section>
            <section>
              <h3>مسیرهای خلق ارزش</h3>
              <div className="st-cards">
                {g.paths.map((p) => (
                  <a key={p.id} href={strategyHref('map', { path: p.id })}>
                    <h4>{p.title}</h4>
                    <p>{p.description}</p>
                    <small>مشاهده در نقشه ←</small>
                  </a>
                ))}
              </div>
            </section>
            <details>
              <summary>مضمون‌های فرایندی</summary>
              {o.clusters.map((c) => (
                <article key={c.id}>
                  <h4>
                    {c.title} · {c.theme_title}
                  </h4>
                  <p>{c.strategic_role}</p>
                </article>
              ))}
            </details>
            <details>
              <summary>تم‌های استراتژیک</summary>
              {g.themes.length ? g.themes.map((t) => <p key={t.id}>{t.title}</p>) : <Empty />}
            </details>
            {o.initiatives.some((initiative) => initiative.schedule) && (
              <section className="st-initiatives">
                <h3>ابتکارهای اجرایی</h3>
                {o.initiatives
                  .filter((initiative) => initiative.schedule)
                  .map((initiative) => (
                    <details key={initiative.id}>
                      <summary>{initiative.title}</summary>
                      <p>{initiative.expected_decision}</p>
                      <Fields
                        entries={[
                          ['زمان‌بندی', initiative.schedule],
                          [g.status === 'draft' ? 'مسئول پیشنهادی' : 'مسئول', initiative.owner_text],
                          ['کد سنجه‌ها', initiative.kpi_ids.map((id) => <Code key={id}>{id} </Code>)],
                        ]}
                      />
                    </details>
                  ))}
              </section>
            )}
          </div>
        );
      }}
    </Load>
  );
}
