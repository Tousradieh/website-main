'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formFieldClass } from '@/lib/form-ui';
import { faNumber, hammasirApi, type AdminOverview } from '@/lib/hammasir';
import AdminRecordDialog from './AdminRecordDialog';
import AdminTable from './AdminTable';

type Unit = AdminOverview['units'][number];

export default function AdminUnits({ token, units, onChanged, onSessionExpired }: {
  token: string;
  units: Unit[];
  onChanged: () => void;
  onSessionExpired: () => void;
}) {
  const [draft, setDraft] = useState<{ unit: Unit | null; id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (unit: Unit | null) => {
    setError(null);
    setDraft({ unit, id: unit?.id ?? '', name: unit?.name ?? '' });
  };

  const run = async (path: string, body: unknown) => {
    setBusy(true);
    setError(null);
    const result = await hammasirApi(path, { token, body });
    setBusy(false);
    if (!result.ok) {
      if (result.status === 401) onSessionExpired();
      else setError(result.error);
      return;
    }
    setDraft(null);
    onChanged();
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="admin-units">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-units" className="font-heading text-lg font-bold text-brand-900">واحدها و کارگاه‌ها</h2>
        <Button type="button" variant="brand" onClick={() => open(null)}><Plus aria-hidden="true" /> افزودن واحد</Button>
      </header>
      <AdminTable label="جدول واحدها و کارگاه‌ها" columns={['شناسه', 'نام', 'نفرات', '']} empty={units.length ? undefined : 'هنوز واحدی ثبت نشده است.'}>
        {units.map((unit) => (
          <tr key={unit.id}>
            <td><bdi dir="ltr">{unit.id}</bdi></td>
            <td className="font-medium text-brand-900">{unit.name}</td>
            <td>{faNumber(unit.members)}</td>
            <td><Button type="button" variant="outline" size="sm" onClick={() => open(unit)} aria-label={`جزئیات ${unit.name}`}>جزئیات</Button></td>
          </tr>
        ))}
      </AdminTable>
      {draft ? (
        <AdminRecordDialog title={draft.unit ? `جزئیات ${draft.unit.name}` : 'افزودن واحد'} busy={busy} onClose={() => setDraft(null)}>
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void run('/api/admin/teams/save', { id: draft.id.trim().toLowerCase(), name: draft.name });
          }} className="space-y-4">
            {draft.unit ? (
              <dl className="grid grid-cols-2 gap-3 rounded-xl bg-brand-50 p-4 text-sm">
                <div><dt>شناسه</dt><dd className="font-semibold"><bdi dir="ltr">{draft.unit.id}</bdi></dd></div>
                <div><dt>نفرات</dt><dd className="font-semibold">{faNumber(draft.unit.members)}</dd></div>
              </dl>
            ) : (
              <label className="grid gap-1.5 text-sm">شناسه واحد
                <input required value={draft.id} onChange={(event) => setDraft({ ...draft, id: event.target.value })} dir="ltr" className={formFieldClass(false)} />
              </label>
            )}
            <label className="grid gap-1.5 text-sm">نام واحد
              <input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={formFieldClass(false)} />
            </label>
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="brand" disabled={busy || !draft.id.trim() || !draft.name.trim()}>{busy ? 'در حال ثبت…' : 'ذخیره'}</Button>
              {draft.unit?.members === 0 ? (
                <Button type="button" variant="outline" disabled={busy} onClick={() => {
                  if (window.confirm(`واحد «${draft.unit?.name}» حذف شود؟`)) void run(`/api/admin/teams/${draft.id}/delete`, {});
                }} className="text-destructive">حذف واحد</Button>
              ) : null}
            </div>
          </form>
        </AdminRecordDialog>
      ) : null}
    </section>
  );
}
