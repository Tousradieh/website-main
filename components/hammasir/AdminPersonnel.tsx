'use client';

import { useState } from 'react';
import { KeyRound, Lock, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useHammasirData } from '@/hooks/useHammasirData';
import { formFieldClass } from '@/lib/form-ui';
import {
  DEPARTMENTS, departmentLabel, faNumber, hammasirApi, type AdminEmployee, type AdminOverview,
} from '@/lib/hammasir';
import AdminRecordDialog from './AdminRecordDialog';
import AdminTable from './AdminTable';
import PanelState from './PanelState';
import PinNotice from './PinNotice';

const EMPTY = { code: '', name: '', teamId: '', department: '', isManager: false, strategyReviewer: false, pin: '' };

export default function AdminPersonnel({ token, units, importRevision, onChanged, onSessionExpired }: {
  token: string;
  units: AdminOverview['units'];
  importRevision: number;
  onChanged: () => void;
  onSessionExpired: () => void;
}) {
  const { data, error, reload } = useHammasirData<{ employees: AdminEmployee[] }>('/api/admin/employees', token, onSessionExpired, importRevision);
  const [selected, setSelected] = useState<AdminEmployee | null>();
  const [draft, setDraft] = useState(EMPTY);
  const [query, setQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [createdPin, setCreatedPin] = useState<{ code: string; name: string; pin: string } | null>(null);
  const [resetPin, setResetPin] = useState<string | null>(null);

  if (!data) return <PanelState error={error} onRetry={reload} />;

  const open = (employee: AdminEmployee | null) => {
    setSelected(employee);
    setResetPin(null);
    setMessage(null);
    setDraft(employee ? {
      code: employee.code,
      name: employee.name,
      teamId: employee.teamId,
      department: employee.department ?? '',
      isManager: employee.isManager === 1,
      strategyReviewer: employee.strategyReviewer === 1,
      pin: '',
    } : EMPTY);
  };

  const run = async (path: string, body: unknown) => {
    setBusy(true);
    setMessage(null);
    const result = await hammasirApi<{ pin?: string }>(path, { token, body });
    setBusy(false);
    if (!result.ok) {
      if (result.status === 401) onSessionExpired();
      else setMessage(result.error);
      return;
    }
    reload();
    return result;
  };

  const save = async () => {
    const result = await run('/api/admin/employees/save', { ...draft, create: !selected });
    if (!result) return;
    if (result.pin) setCreatedPin({ code: draft.code, name: draft.name, pin: result.pin });
    setSelected(undefined);
    onChanged();
  };

  const changePin = async (employee: AdminEmployee) => {
    if (!window.confirm(`برای «${employee.name}» رمز جدید ساخته شود؟ رمز قبلی باطل و فرد از همه دستگاه‌ها خارج می‌شود.`)) return;
    const result = await run(`/api/admin/employees/${employee.code}/pin`, {});
    if (!result?.pin) return;
    setSelected({ ...employee, locked: 0 });
    setResetPin(result.pin);
  };

  const remove = async (employee: AdminEmployee) => {
    if (!window.confirm(`«${employee.name}» و همه امتیازها، پاسخ‌ها و پروژه‌هایش برای همیشه حذف شود؟`)) return;
    if (await run(`/api/admin/employees/${employee.code}/delete`, {})) {
      setSelected(undefined);
      onChanged();
    }
  };

  const q = query.trim().toLowerCase();
  const rows = data.employees.filter((employee) =>
    (!teamFilter || employee.teamId === teamFilter) &&
    (!q || employee.name.toLowerCase().includes(q) || employee.code.toLowerCase().includes(q)),
  );

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="admin-personnel">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-personnel" className="font-heading text-lg font-bold text-brand-900">
          پرسنل <span className="text-sm font-normal text-muted-foreground">({faNumber(data.employees.length)} نفر)</span>
        </h2>
        <Button type="button" variant="brand" onClick={() => open(null)}><Plus aria-hidden="true" /> افزودن نفر</Button>
      </header>
      {createdPin ? <PinNotice {...createdPin} onClose={() => setCreatedPin(null)} /> : null}
      {error ? <PanelState error={error} onRetry={reload} /> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="relative">
          <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جستجو با نام یا کد" aria-label="جستجوی پرسنل" className={`${formFieldClass(false)} w-full pr-9`} />
        </div>
        <select value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)} aria-label="فیلتر واحد" className={formFieldClass(false)}>
          <option value="">همه واحدها</option>
          {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
        </select>
      </div>
      <AdminTable label="جدول پرسنل" columns={['کد', 'نام', 'واحد / کارگاه', 'واحد سازمانی', '']} empty={rows.length ? undefined : 'کسی پیدا نشد.'}>
        {rows.map((employee) => (
          <tr key={employee.code}>
            <td><bdi dir="ltr">{employee.code}</bdi></td>
            <td className="text-brand-900">
              <span className="font-medium">{employee.name}</span>
              {employee.isManager ? <span className="mr-1 rounded bg-gold/20 px-1.5 py-0.5 text-xs">مدیر</span> : null}
              {employee.locked ? <Lock size={13} className="mr-1 inline text-destructive" aria-label="حساب قفل است" /> : null}
              {employee.jobTitle ? <span className="block text-xs text-muted-foreground">{employee.jobTitle}</span> : null}
            </td>
            <td>{employee.teamName}</td>
            <td>{departmentLabel(employee.department)}</td>
            <td><Button type="button" variant="outline" size="sm" onClick={() => open(employee)} aria-label={`جزئیات ${employee.name}`}>جزئیات</Button></td>
          </tr>
        ))}
      </AdminTable>
      {selected !== undefined ? (
        <AdminRecordDialog title={selected ? `جزئیات ${selected.name}` : 'افزودن نفر جدید'} busy={busy} onClose={() => setSelected(undefined)}>
          {selected ? (
            <dl className="mb-4 grid gap-3 rounded-xl bg-brand-50 p-4 text-sm sm:grid-cols-3">
              <div><dt>عنوان شغلی</dt><dd className="font-semibold [overflow-wrap:anywhere]">{selected.jobTitle || '—'}</dd></div>
              <div><dt>تلفن همراه</dt><dd className="font-semibold"><bdi dir="ltr">{selected.mobile || '—'}</bdi></dd></div>
              <div><dt>وضعیت حساب</dt><dd className="font-semibold">{selected.locked ? 'قفل‌شده' : 'بدون قفل'}</dd></div>
            </dl>
          ) : null}
          {selected && resetPin ? <PinNotice code={selected.code} name={selected.name} pin={resetPin} onClose={() => setResetPin(null)} /> : null}
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void save();
          }} className="space-y-4">
            <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm">کد پرسنلی
                <input required value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} readOnly={!!selected} dir="ltr" className={formFieldClass(false)} />
              </label>
              <label className="grid gap-1.5 text-sm">نام و نام خانوادگی
                <input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={formFieldClass(false)} />
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm">واحد / کارگاه
                <select required value={draft.teamId} onChange={(event) => setDraft({ ...draft, teamId: event.target.value })} className={formFieldClass(false)}>
                  <option value="">انتخاب کنید...</option>
                  {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm">واحد سازمانی (مسیر آموزشی)
                <select value={draft.department} onChange={(event) => setDraft({ ...draft, department: event.target.value })} className={formFieldClass(false)}>
                  <option value="">تعیین نشده (مسیرهای مشترک)</option>
                  {DEPARTMENTS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </label>
              {!selected ? (
                <label className="grid gap-1.5 text-sm sm:col-span-2">رمز (خالی = ساخت خودکار ۶ رقمی)
                  <input value={draft.pin} onChange={(event) => setDraft({ ...draft, pin: event.target.value })} inputMode="numeric" dir="ltr" className={formFieldClass(false)} />
                </label>
              ) : null}
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={draft.isManager} onChange={(event) => setDraft({ ...draft, isManager: event.target.checked })} className="size-4 shrink-0 accent-brand-700" />
                مدیر یا سرپرست (دسترسی «تیم من»)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={draft.strategyReviewer} onChange={(event) => setDraft({ ...draft, strategyReviewer: event.target.checked })} className="size-4 shrink-0 accent-brand-700" />
                مجوز مرور پیش‌نویس استراتژی
              </label>
            </fieldset>
            {message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="brand" disabled={busy || !draft.code.trim() || !draft.name.trim() || !draft.teamId}>
                {busy ? 'در حال ثبت…' : selected ? 'ذخیره تغییرات' : 'افزودن و ساخت رمز'}
              </Button>
              {selected ? (
                <>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => changePin(selected)}><KeyRound aria-hidden="true" /> رمز جدید</Button>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => remove(selected)} className="text-destructive">حذف نفر</Button>
                </>
              ) : null}
            </div>
          </form>
        </AdminRecordDialog>
      ) : null}
    </section>
  );
}
