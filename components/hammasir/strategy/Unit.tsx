import type { VersionedGraph as Graph, UnitDetail } from '@/lib/strategy/types';
import { Code, Empty, Load, Sources, detailPath, statusLabel, type Access } from './Common';
import { strategyHref, type Route } from './navigation';

export default function Unit({ graph: g, route, access }: { graph: Graph; route: Route; access: Access }) {
  const id = route.params.get('unit') ?? '';
  const unit = g.units.find((u) => u.id === id);
  const structure = unit?.structure ?? route.params.get('structure') ?? g.defaultStructure;
  const name = (key: string) => g.units.find((u) => u.id === key)?.title ?? key;
  const link = (key: string) => (
    <a key={key} href={strategyHref('map', { objective: key, focus: 'out' })}>
      <Code>{key}</Code> {g.objectives.find((n) => n.id === key)?.title} · مشاهده مسیر اثرگذاری در نقشه
    </a>
  );
  return (
    <section className="st-stack">
      <h3>مشارکت واحد در استراتژی</h3>
      <p>{g.unitNotice}</p>
      <div className="st-tools">
        <label>
          ساختار
          <select value={structure} onChange={(e) => route.update({ structure: e.target.value, unit: '' })}>
            <option value="proposed">ساختار پیشنهادی – نیازمند تصویب</option>
            <option value="current">ساختار فعلی گزارش‌شده</option>
          </select>
        </label>
        <label>
          واحد سازمانی
          <select value={id} onChange={(e) => route.update({ unit: e.target.value })}>
            <option value="">انتخاب واحد</option>
            {g.units
              .filter((u) => u.structure === structure)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.title}
                </option>
              ))}
          </select>
        </label>
      </div>
      {!id ? (
        <Empty>برای دیدن فعالیت‌ها و اهداف مرتبط، یک واحد انتخاب کنید.</Empty>
      ) : !unit ? (
        <Empty>واحد پیدا نشد.</Empty>
      ) : (
        <Load<{ detail: UnitDetail }> path={detailPath('unit', id, g.revision)} access={access}>
          {({ detail: d }) => (
            <>
              <h3>{d.title}</h3>
              <section>
                <h4>مشارکت در اهداف</h4>
                {d.assignments.length ? (
                  <ul>
                    {d.assignments.map((a) => (
                      <li key={a.objective_id}>
                        {link(a.objective_id)}
                        <small>
                          {a.is_accountable_owner && a.approval_status === 'approved'
                            ? 'مسئول اصلی مصوب'
                            : 'مشارکت · ' + statusLabel(a.approval_status)}
                        </small>
                        {a.note && <p>{a.note}</p>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty />
                )}
              </section>
              <section>
                <h4>فعالیت‌ها و همکاری بین واحدها</h4>
                {d.activities.length ? (
                  d.activities.map((a) => (
                    <article key={a.id}>
                      <strong>{a.title}</strong>
                      <small>انتساب فعالیت · {statusLabel(a.approval_status)}</small>
                      <p>{a.description}</p>
                      {a.unit_ids.length > 1 && (
                        <p>
                          واحدهای همکار ·{' '}
                          {a.unit_ids
                            .filter((u) => u !== id)
                            .map(name)
                            .join('، ')}
                        </p>
                      )}
                      <div className="st-links">{a.objective_ids.map(link)}</div>
                    </article>
                  ))
                ) : (
                  <Empty />
                )}
              </section>
              <section>
                <h4>قواعد تصمیم‌گیری مرتبط</h4>
                {d.rules.length ? (
                  d.rules.map((r) => (
                    <details key={r.id}>
                      <summary>{r.title}</summary>
                      <small>{r.unitLinked ? 'مرتبط با واحد' : 'مرتبط از طریق اهداف واحد'}</small>
                      <p>{r.description}</p>
                    </details>
                  ))
                ) : (
                  <Empty />
                )}
              </section>
              <Sources items={d.sources} />
            </>
          )}
        </Load>
      )}
    </section>
  );
}
