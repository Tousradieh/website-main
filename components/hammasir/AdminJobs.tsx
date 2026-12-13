'use client';

import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useHammasirData } from '@/hooks/useHammasirData';
import { formFieldClass } from '@/lib/form-ui';
import { hammasirApi } from '@/lib/hammasir';
import type { AdminJobPosition, JobPosition } from '@/lib/types';
import AdminRecordDialog from './AdminRecordDialog';
import AdminTable from './AdminTable';
import PanelState from './PanelState';

const JOBS_API = '/api/admin/jobs';

const JOB_FIELDS = [
  { name: 'title', label: 'عنوان شغلی', required: true },
  { name: 'department', label: 'واحد سازمانی', required: true },
  { name: 'location', label: 'شهر', required: true },
  { name: 'type', label: 'نوع همکاری (اختیاری)', required: false },
] as const;

type Editor = { id: string; job?: AdminJobPosition };

export default function AdminJobs({ token, onSessionExpired }: {
  token: string;
  onSessionExpired: () => void;
}) {
  const { data, error: listError, reload } = useHammasirData<{ jobs: AdminJobPosition[] }>(
    JOBS_API, token, onSessionExpired,
  );
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const open = (job?: AdminJobPosition) => {
    setError(null);
    setNotice('');
    setEditor({ id: job?.id ?? crypto.randomUUID(), job });
  };

  const run = async (path: string, body: unknown, message: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await hammasirApi<{ job: AdminJobPosition }>(path, { token, body });
    setBusy(false);
    if (!result.ok) {
      if (result.status === 401) onSessionExpired();
      else {
        setError(result.error);
        if (result.status === 409) reload();
      }
      return;
    }
    setEditor(null);
    setNotice(message);
    reload();
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="admin-jobs">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-jobs" className="font-heading text-lg font-bold text-brand-900">مدیریت آگهی‌های استخدام</h2>
        <Button type="button" variant="brand" disabled={!data || !!listError} onClick={() => open()}>
          <Plus aria-hidden="true" /> افزودن آگهی
        </Button>
      </header>
      <p role="status" className="text-sm text-brand-700">{notice}</p>
      {!data || listError ? <PanelState error={listError} onRetry={reload} /> : (
        <AdminTable label="فهرست آگهی‌های شغلی" columns={['عنوان شغلی', 'شهر', 'وضعیت', '']}
          empty={data.jobs.length ? undefined : 'هنوز آگهی شغلی ثبت نشده است.'}>
          {data.jobs.map((job) => (
            <tr key={job.id}>
              <td className="font-medium text-brand-900">{job.title}</td>
              <td>{job.location}</td>
              <td>{job.status === 'published' ? 'منتشرشده' : 'بسته‌شده'}</td>
              <td>
                <Button type="button" variant="outline" size="sm" onClick={() => open(job)}
                  aria-label={`ویرایش ${job.title}`}>ویرایش</Button>
              </td>
            </tr>
          ))}
        </AdminTable>
      )}

      {editor ? (
        <AdminRecordDialog title={editor.job ? `ویرایش ${editor.job.title}` : 'افزودن آگهی شغلی'} busy={busy}
          onClose={() => setEditor(null)}>
          <JobForm
            editor={editor}
            busy={busy}
            error={error}
            onSave={(job) => {
              const path = editor.job ? `${JOBS_API}/${editor.id}/save` : JOBS_API;
              void run(path, job, editor.job ? 'تغییرات ذخیره شد.' : 'آگهی روی سایت منتشر شد.');
            }}
            onToggleStatus={() => {
              const closing = editor.job?.status === 'published';
              if (closing && !window.confirm('این آگهی بسته و از صفحه موقعیت‌های شغلی برداشته شود؟')) return;
              void run(`${JOBS_API}/${editor.id}/status`, { status: closing ? 'closed' : 'published' },
                closing ? 'آگهی بسته شد.' : 'آگهی دوباره روی سایت منتشر شد.');
            }}
          />
        </AdminRecordDialog>
      ) : null}
    </section>
  );
}

function lines(value: string) {
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function JobForm({ editor: { id, job }, busy, error, onSave, onToggleStatus }: {
  editor: Editor;
  busy: boolean;
  error: string | null;
  onSave: (job: JobPosition) => void;
  onToggleStatus: () => void;
}) {
  const [sections, setSections] = useState(() => job?.responsibilitySections.map((section, index) => ({
    ...section, key: String(index),
  })) ?? [{ key: '0', title: 'شرح وظایف و مسئولیت‌ها', items: [] }]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const value = (name: string) => String(values.get(name) ?? '').trim();
    const software = lines(value('software'));
    onSave({
      id,
      title: value('title'),
      department: value('department'),
      location: value('location'),
      type: value('type') || undefined,
      description: value('description'),
      responsibilitySections: sections.map(({ key }) => ({
        title: value(`section-title-${key}`),
        items: lines(value(`section-items-${key}`)),
      })),
      requirements: lines(value('requirements')),
      software: software.length ? software : undefined,
    });
  };

  const fieldClass = formFieldClass(false);
  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={busy} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {JOB_FIELDS.map(({ name, label, required }) => (
            <label key={name} className="grid gap-1.5 text-sm">
              {label}
              <input name={name} required={required} defaultValue={job?.[name]} className={fieldClass} />
            </label>
          ))}
        </div>
        <label className="grid gap-1.5 text-sm">
          خلاصه آگهی
          <textarea name="description" rows={3} required defaultValue={job?.description} className={fieldClass} />
        </label>

        <div className="space-y-3">
          <h4 className="text-sm font-bold text-brand-900">شرح وظایف</h4>
          {sections.map((section, index) => (
            <div key={section.key} className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
              <label className="grid gap-1.5 text-sm">
                عنوان بخش وظایف
                <input name={`section-title-${section.key}`} required defaultValue={section.title} className={fieldClass} />
              </label>
              <label className="grid gap-1.5 text-sm">
                وظایف این بخش (هر مورد در یک سطر)
                <textarea name={`section-items-${section.key}`} rows={4} required
                  defaultValue={section.items.join('\n')} className={fieldClass} />
              </label>
              {sections.length > 1 ? (
                <Button type="button" variant="outline" size="sm" aria-label={`حذف بخش وظایف ${index + 1}`}
                  onClick={() => setSections((current) => current.filter(({ key }) => key !== section.key))}>
                  حذف این بخش
                </Button>
              ) : null}
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => {
            const key = crypto.randomUUID();
            setSections((current) => [...current, { key, title: '', items: [] }]);
          }}>
            <Plus aria-hidden="true" /> افزودن بخش وظایف
          </Button>
        </div>

        <label className="grid gap-1.5 text-sm">
          شرایط احراز (هر مورد در یک سطر)
          <textarea name="requirements" rows={4} required defaultValue={job?.requirements.join('\n')} className={fieldClass} />
        </label>
        <label className="grid gap-1.5 text-sm">
          مهارت‌های نرم‌افزاری (اختیاری، هر مورد در یک سطر)
          <textarea name="software" rows={3} defaultValue={job?.software?.join('\n')} className={fieldClass} />
        </label>
      </fieldset>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="brand" type="submit" disabled={busy}>
          {busy ? 'در حال ثبت…' : job ? 'ذخیره تغییرات' : 'انتشار آگهی'}
        </Button>
        {job ? (
          <Button variant="outline" type="button" disabled={busy} onClick={onToggleStatus}>
            {job.status === 'published' ? 'بستن آگهی' : 'انتشار مجدد'}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
