'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useHammasirData } from '@/hooks/useHammasirData';
import { formFieldClass } from '@/lib/form-ui';
import {
  CAMPAIGN_WEEKS, faNumber, hammasirApi, type AdminEmployee, type AdminMission, type AdminOverview,
} from '@/lib/hammasir';
import { cn } from '@/lib/utils';
import AdminRecordDialog from './AdminRecordDialog';
import AdminTable from './AdminTable';
import PanelState from './PanelState';

const WEEKS = Array.from({ length: CAMPAIGN_WEEKS }, (_, i) => i + 1);
const time = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' });

function recipient(mission: AdminMission) {
  return mission.teamId ? (mission.teamName ?? mission.teamId) : (mission.employeeName ?? mission.employeeCode ?? '—');
}

export default function AdminMissions({ token, units, currentWeek, importRevision, onChanged, onSessionExpired }: {
  token: string;
  units: AdminOverview['units'];
  currentWeek: number;
  importRevision: number;
  onChanged: () => void;
  onSessionExpired: () => void;
}) {
  const [cursors, setCursors] = useState(['']);
  const before = cursors[cursors.length - 1];
  const missions = useHammasirData<{ missions: AdminMission[]; nextBefore: number | null }>(`/api/admin/missions?before=${before}`, token, onSessionExpired, importRevision);
  const people = useHammasirData<{ employees: AdminEmployee[] }>('/api/admin/employees', token, onSessionExpired, importRevision);
  const [selected, setSelected] = useState<AdminMission | null>();
  const [targetKind, setTargetKind] = useState<'person' | 'team'>('person');
  const [target, setTarget] = useState('');
  const [week, setWeek] = useState('');
  const [points, setPoints] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (mission: AdminMission | null) => {
    setSelected(mission);
    setTargetKind('person');
    setTarget('');
    setWeek(String(mission?.week ?? Math.max(1, currentWeek)));
    setPoints(String(mission?.points ?? 20));
    setNote(mission?.note ?? '');
    setError(null);
  };

  const previous = () => setCursors((pages) => pages.slice(0, -1));

  const run = async (path: string, body: unknown) => {
    setBusy(true);
    setError(null);
    const result = await hammasirApi(path, { token, body });
    setBusy(false);
    if (!result.ok) {
      if (result.status === 401) onSessionExpired();
      else setError(result.error);
      return false;
    }
    setSelected(undefined);
    onChanged();
    return true;
  };

  const save = async () => {
    const recipientFields = selected
      ? { id: selected.id }
      : targetKind === 'person' ? { employeeCode: target.split('—')[0].trim() } : { teamId: target };
    if (await run('/api/admin/missions/save', { ...recipientFields, week: Number(week), points: Number(points), note })) {
      if (selected || !before) missions.reload();
      else setCursors(['']);
    }
  };

  const remove = async (mission: AdminMission) => {
    if (!window.confirm(`امتیاز مأموریت «${recipient(mission)}» حذف شود؟`)) return;
    if (await run(`/api/admin/missions/${mission.id}/delete`, {})) {
      if (before && missions.data?.missions.length === 1) previous();
      else missions.reload();
    }
  };

  const rows = missions.data?.missions;
  const next = missions.data?.nextBefore;
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="admin-missions">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="admin-missions" className="font-heading text-lg font-bold text-brand-900">امتیاز مأموریت‌ها</h2>
          <p className="mt-1 text-sm text-muted-foreground">امتیاز واحد به همه اعضای آن واحد می‌رسد.</p>
        </div>
        <Button type="button" variant="brand" onClick={() => open(null)}><Plus aria-hidden="true" /> ثبت امتیاز</Button>
      </header>
      {rows && missions.error ? <PanelState error={missions.error} onRetry={missions.reload} /> : null}
      {rows ? (
        <AdminTable label="جدول امتیاز مأموریت‌ها" columns={['گیرنده', 'هفته', 'امتیاز', 'توضیح', '']} empty={rows.length ? undefined : 'امتیازی در این صفحه ثبت نشده است.'}>
          {rows.map((mission) => (
            <tr key={mission.id}>
              <td><span className="font-medium text-brand-900">{recipient(mission)}</span><span className="block text-xs text-muted-foreground">{mission.teamId ? 'واحد' : <bdi dir="ltr">{mission.employeeCode}</bdi>}</span></td>
              <td>{faNumber(mission.week)}</td>
              <td className={cn('font-bold', mission.points < 0 ? 'text-destructive' : 'text-success')}>{faNumber(mission.points)}</td>
              <td><span className="line-clamp-2 max-w-80">{mission.note || '—'}</span></td>
              <td><Button type="button" variant="outline" size="sm" onClick={() => open(mission)} aria-label={`جزئیات امتیاز ${recipient(mission)}، ردیف ${faNumber(mission.id)}`}>جزئیات</Button></td>
            </tr>
          ))}
        </AdminTable>
      ) : <PanelState error={missions.error} onRetry={missions.reload} />}
      <nav className="flex flex-wrap items-center justify-between gap-2" aria-label="صفحه‌بندی امتیاز مأموریت‌ها">
        <Button type="button" variant="outline" size="sm" disabled={!before || (!rows && !missions.error)} onClick={previous}>صفحه قبل</Button>
        <span role="status" className="text-sm text-muted-foreground">صفحه {faNumber(cursors.length)}</span>
        <Button type="button" variant="outline" size="sm" disabled={next == null} onClick={() => setCursors((pages) => [...pages, String(next)])}>صفحه بعد</Button>
      </nav>
      {selected !== undefined ? (
        <AdminRecordDialog title={selected ? `جزئیات امتیاز ${recipient(selected)}` : 'ثبت امتیاز مأموریت'} busy={busy} onClose={() => setSelected(undefined)}>
          {selected ? (
            <dl className="mb-4 grid gap-3 rounded-xl bg-brand-50 p-4 text-sm sm:grid-cols-2">
              <div><dt>گیرنده</dt><dd className="font-semibold">{recipient(selected)} · <bdi dir="ltr">{selected.teamId ?? selected.employeeCode}</bdi></dd></div>
              <div><dt>زمان ثبت</dt><dd className="font-semibold">{time.format(selected.createdAt)}</dd></div>
            </dl>
          ) : null}
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void save();
          }} className="space-y-4">
            <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
              {!selected ? (
                <>
                  <label className="grid gap-1.5 text-sm">نوع گیرنده
                    <select value={targetKind} onChange={(event) => {
                      setTargetKind(event.target.value === 'team' ? 'team' : 'person');
                      setTarget('');
                    }} className={formFieldClass(false)}>
                      <option value="person">یک نفر</option>
                      <option value="team">کل یک واحد</option>
                    </select>
                  </label>
                  {targetKind === 'person' ? (
                    <div className="min-w-0">
                      <label className="grid gap-1.5 text-sm">کد پرسنلی یا نام
                        <input required list="mission-people" value={target} onChange={(event) => setTarget(event.target.value)} className={formFieldClass(false)} />
                        <datalist id="mission-people">
                          {people.data?.employees.map((employee) => <option key={employee.code} value={`${employee.code} — ${employee.name}`} />)}
                        </datalist>
                      </label>
                      {people.error ? <PanelState error={people.error} onRetry={people.reload} /> : null}
                    </div>
                  ) : (
                    <label className="grid min-w-0 gap-1.5 text-sm">واحد یا کارگاه
                      <select required value={target} onChange={(event) => setTarget(event.target.value)} className={formFieldClass(false)}>
                        <option value="">انتخاب کنید...</option>
                        {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                      </select>
                    </label>
                  )}
                </>
              ) : null}
              <label className="grid gap-1.5 text-sm">هفته
                <select value={week} onChange={(event) => setWeek(event.target.value)} className={formFieldClass(false)}>
                  {WEEKS.map((number) => <option key={number} value={number}>{faNumber(number)}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm">امتیاز
                <input required type="number" step={1} min={-10000} max={10000} value={points} onChange={(event) => setPoints(event.target.value)} dir="ltr" className={formFieldClass(false)} />
              </label>
              <label className="grid gap-1.5 text-sm sm:col-span-2">توضیح
                <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} rows={4} className={formFieldClass(false)} />
              </label>
            </fieldset>
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="brand" disabled={busy || (!selected && !target.trim()) || !points}>{busy ? 'در حال ثبت…' : 'ذخیره امتیاز'}</Button>
              {selected ? <Button type="button" variant="outline" disabled={busy} onClick={() => remove(selected)} className="text-destructive">حذف امتیاز</Button> : null}
            </div>
          </form>
        </AdminRecordDialog>
      ) : null}
    </section>
  );
}
