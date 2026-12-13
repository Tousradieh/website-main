'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import { BookOpenCheck, Briefcase, ClipboardCheck, Compass, Database, Gift, LayoutDashboard, Loader2, LogOut, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formFieldClass } from '@/lib/form-ui';
import { cn } from '@/lib/utils';
import { useHammasirData } from '@/hooks/useHammasirData';
import { useStoredToken } from '@/hooks/useStoredToken';
import {
  activityKind,
  adminToken,
  audienceLabel,
  DEPARTMENTS,
  improvementCategoryLabel,
  faNumber,
  hammasirApi,
  type AdminOverview,
} from '@/lib/hammasir';
import AdminAccessSettings from './AdminAccessSettings';
import AdminTable from './AdminTable';
import PanelState from './PanelState';
import { changeHash, strategyHref, usePortalHash } from './strategy/navigation';
import ActivityForm from './ActivityForm';
import CapstoneReview from './CapstoneReview';
import ClaimReview from './ClaimReview';
import AdminMissions from './AdminMissions';
import AdminJobs from './AdminJobs';
import AdminPeople from './AdminPeople';
import AdminPersonnel from './AdminPersonnel';
import AdminStore from './AdminStore';
import AdminUnits from './AdminUnits';
import ImportBox from './ImportBox';
import ImprovementReview from './ImprovementReview';
import QuizForm from './QuizForm';

const Explorer = dynamic(() => import('./strategy/Explorer'));

const ADMIN_SECTIONS = [
  { id: 'dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { id: 'strategy', label: 'راهنمای استراتژی', icon: Compass },
  { id: 'data', label: 'اطلاعات پایه', icon: Database },
  { id: 'approvals', label: 'تأییدها', icon: ClipboardCheck },
  { id: 'content', label: 'دوره‌ها و کوییزها', icon: BookOpenCheck },
  { id: 'store', label: 'جوایز و قرعه‌کشی', icon: Gift },
  { id: 'jobs', label: 'آگهی‌های شغلی', icon: Briefcase },
] as const;

const RECORD_SECTIONS = [
  { id: 'units', label: 'واحدها و کارگاه‌ها' },
  { id: 'personnel', label: 'پرسنل' },
  { id: 'missions', label: 'امتیاز مأموریت‌ها' },
  { id: 'imports', label: 'ورود گروهی' },
] as const;

type AdminSection = (typeof ADMIN_SECTIONS)[number]['id'];

export default function AdminPanel() {
  const token = useStoredToken(adminToken);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    try {
      sessionStorage.removeItem('hammasir-admin-token');
    } catch {
      // Storage is unavailable in this browser context.
    }
  }, []);
  const signOut = useCallback(() => {
    const current = adminToken.get();
    adminToken.set(null);
    if (current) void hammasirApi('/api/admin/logout', { token: current, body: {} });
  }, []);
  const expire = useCallback(() => {
    setError('برای ادامه دوباره وارد پنل مدیریت شوید.');
    adminToken.set(null);
  }, []);

  if (token === undefined) return null;
  if (token) return <AdminWorkspace key={token} token={token} onSignOut={signOut} onSessionExpired={expire} />;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = password.trim();
    if (!value || checking) return;
    setChecking(true);
    setError(null);
    const result = await hammasirApi<{ token: string }>('/api/admin/login', { body: { password: value } });
    setChecking(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPassword('');
    adminToken.set(result.token);
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 sm:p-8">
      <h2 className="font-heading text-xl font-bold text-brand-900">ورود به پنل مدیریت</h2>
      <label className="grid gap-1.5 text-sm font-medium text-brand-900">
        رمز مدیریت
        <input id="admin-password" type="password" autoComplete="current-password" value={password}
          onChange={(event) => setPassword(event.target.value)} dir="ltr" className={formFieldClass(false)} />
      </label>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" variant="brand" disabled={checking || !password.trim()} className="w-full">
        {checking ? <><Loader2 className="animate-spin" aria-hidden="true" /> در حال ورود…</> : 'ورود'}
      </Button>
    </form>
  );
}

function AdminWorkspace({ token, onSignOut, onSessionExpired }: {
  token: string;
  onSignOut: () => void;
  onSessionExpired: () => void;
}) {
  const { data: overview, error: overviewError, reload: refresh } = useHammasirData<AdminOverview>('/api/admin/overview', token, onSessionExpired);
  const [localSection, setSection] = useState<Exclude<AdminSection, 'strategy'>>('dashboard');
  const [recordSection, setRecordSection] = useState<(typeof RECORD_SECTIONS)[number]['id']>('units');
  const [importRevision, setImportRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const hash = usePortalHash();
  const section = /^#strategy(?:\/|$)/.test(hash) ? 'strategy' : localSection;

  const refreshAfterImport = () => {
    refresh();
    setImportRevision((revision) => revision + 1);
  };

  const navigate = (id: AdminSection) => {
    if (id === 'strategy') {
      if (section !== 'strategy') changeHash(strategyHref('map'));
      return;
    }
    setSection(id);
    if (section === 'strategy') changeHash('');
  };

  const remove = async (path: string, confirmation: string) => {
    if (!window.confirm(confirmation)) return;
    setError(null);
    const result = await hammasirApi(path, { token, body: {} });
    if (result.ok) refresh();
    else if (result.status === 401) onSessionExpired();
    else setError(result.error);
  };

  if (!overview) {
    return (
      <div className="space-y-4">
        <PanelState error={overviewError} onRetry={refresh} />
        {overviewError ? <Button type="button" variant="outline" onClick={onSignOut}>خروج</Button> : null}
      </div>
    );
  }

  const {
    counts,
    campaign,
    teams,
    units,
    quizzes,
    activities,
    pendingClaims,
    pendingCapstones,
    pendingImprovements,
    topImprovements,
    rewards,
    pendingRedemptions,
    tracks,
  } = overview;
  const badges: Partial<Record<AdminSection, number>> = {
    approvals: pendingImprovements.length + pendingCapstones.length + pendingClaims.length,
    store: pendingRedemptions.length,
  };
  const stats = [
    { label: 'پرسنل ثبت‌شده', value: counts.employees },
    { label: 'پرسنل فعال', value: counts.active },
    { label: 'مدیران و سرپرستان', value: counts.managers },
    { label: 'پروفایل تکمیل‌شده', value: counts.profiles },
    { label: 'آزمون‌های پاسخ‌داده‌شده', value: counts.attempts },
    { label: 'هفته کمپین', value: campaign.week },
  ];

  return (
    <div dir="rtl" className="space-y-5">
      <header className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-bold text-brand-900">{ADMIN_SECTIONS.find((item) => item.id === section)?.label}</h2>
          <Button type="button" variant="outline" onClick={onSignOut}>
            <LogOut aria-hidden="true" /> خروج
          </Button>
        </div>
        <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7" aria-label="بخش‌های پنل مدیریت">
          {ADMIN_SECTIONS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => navigate(id)} aria-current={section === id ? 'page' : undefined}
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-lg border px-2.5 py-2 text-start text-xs font-medium focus-visible:outline-2 focus-visible:outline-brand-700 sm:text-sm',
                section === id ? 'border-brand-800 bg-brand-800 text-white' : 'border-border bg-background text-brand-900 hover:bg-brand-50',
              )}
            >
              <Icon size={16} aria-hidden="true" className="shrink-0" />
              {label}
              {badges[id] ? <span className="ms-auto rounded-full bg-gold px-1.5 text-xs text-brand-900">{faNumber(badges[id]!)}</span> : null}
            </button>
          ))}
        </nav>
      </header>

      {overviewError ? <PanelState error={overviewError} onRetry={refresh} /> : null}
      {error && section === 'content' ? (
        <p role="alert" className="rounded-md border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
      ) : null}

      <div hidden={section !== 'dashboard'}>
        <AdminAccessSettings token={token} onSessionExpired={onSessionExpired} />
      </div>

      {section === 'strategy' ? <Explorer hash={hash} access={{ token, onExpired: onSessionExpired, admin: true }} /> : null}
      {section === 'jobs' ? <AdminJobs token={token} onSessionExpired={onSessionExpired} /> : null}

      {section === 'dashboard' ? (
        <>
          <dl className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {stats.map((stat) => (
              <div key={stat.label} className="bg-card rounded-2xl border border-border p-4">
                <dt className="text-xs text-muted-foreground">{stat.label}</dt>
                <dd className="font-heading font-black text-2xl text-brand-900 mt-1">{faNumber(stat.value)}</dd>
              </div>
            ))}
          </dl>

          {counts.noDepartment > 0 ? (
            <p className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-brand-900">
              برای {faNumber(counts.noDepartment)} نفر حوزه کاری ثبت نشده است و مسیر تخصصی آن‌ها نمایش داده نمی‌شود. ستون
              پنجم فایل پرسنل را کامل کنید.
            </p>
          ) : null}

          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6" aria-labelledby="admin-tracks">
            <h2 id="admin-tracks" className="font-heading font-bold text-brand-900 text-lg mb-4">
              مسیرهای آموزشی
            </h2>
            <AdminTable label="مسیرهای آموزشی" columns={['مسیر', 'مخاطب', 'شروع‌کرده', 'تکمیل‌کرده']} empty={tracks.length ? undefined : 'هنوز مسیر آموزشی ثبت نشده است.'}>
              {tracks.map((track) => (
                <tr key={track.id}>
                  <td className="text-brand-900">{track.title}</td>
                  <td>
                    {audienceLabel(track.audience)}
                  </td>
                  <td>{faNumber(track.started)}</td>
                  <td>{faNumber(track.completed)}</td>
                </tr>
              ))}
            </AdminTable>
          </section>

          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6" aria-labelledby="admin-league">
            <h2 id="admin-league" className="font-heading font-bold text-brand-900 text-lg mb-4">
              واحدها و لیگ
            </h2>
            <AdminTable label="واحدها و لیگ" columns={['شناسه', 'نام', 'نفرات', 'رتبه', 'امتیاز', 'مشارکت']} empty={units.length ? undefined : 'هنوز واحدی ثبت نشده است.'}>
              {units.map((unit) => {
                const standing = teams.find((team) => team.id === unit.id);
                return (
                  <tr key={unit.id}>
                    <td><bdi dir="ltr">{unit.id}</bdi></td>
                    <td className="text-brand-900">{unit.name}</td>
                    <td>{faNumber(unit.members)}</td>
                    <td>{standing ? faNumber(standing.rank) : '—'}</td>
                    <td>{standing ? faNumber(standing.score) : '—'}</td>
                    <td>{standing ? `٪${faNumber(standing.participation)}` : '—'}</td>
                  </tr>
                );
              })}
            </AdminTable>
          </section>
        </>
      ) : null}

      {section === 'approvals' ? (
        <>
          <ImprovementReview token={token} projects={pendingImprovements} onReviewed={refresh} />

          {topImprovements.length ? (
            <section className="bg-card rounded-2xl border border-border p-5 sm:p-6" aria-labelledby="admin-top-improvements">
              <h2 id="admin-top-improvements" className="font-heading font-bold text-brand-900 text-lg mb-3">
                رتبه‌بندی پروژه‌های بهبود (۱۲ پروژه برتر جایزه می‌گیرند)
              </h2>
              <AdminTable label="رتبه‌بندی پروژه‌های بهبود" columns={['رتبه', 'پروژه', 'فرد و واحد', 'سهولت', 'اثر', 'امتیاز']}>
                {topImprovements.map((project, i) => (
                  <tr key={project.id} className={i < 12 ? 'bg-gold/5' : ''}>
                    <td>{faNumber(i + 1)}</td>
                    <td className="text-brand-900">
                      {project.title}
                      <span className="block text-xs text-muted-foreground">{improvementCategoryLabel(project.category)}</span>
                    </td>
                    <td className="text-xs">
                      {project.employeeName} · {project.teamName}
                    </td>
                    <td>{faNumber(project.ease)}</td>
                    <td>{faNumber(project.impact)}</td>
                    <td className="font-bold">{faNumber(project.points)}</td>
                  </tr>
                ))}
              </AdminTable>
            </section>
          ) : null}

          <CapstoneReview token={token} capstones={pendingCapstones} onReviewed={refresh} />

          <ClaimReview token={token} claims={pendingClaims} onReviewed={refresh} />
        </>
      ) : null}

      {section === 'data' ? (
        <>
          <nav className="flex flex-wrap gap-2" aria-label="بخش‌های اطلاعات پایه">
            {RECORD_SECTIONS.map(({ id, label }) => (
              <Button key={id} type="button" variant={recordSection === id ? 'brand' : 'outline'} size="sm"
                onClick={() => setRecordSection(id)} aria-current={recordSection === id ? 'page' : undefined}>{label}</Button>
            ))}
          </nav>
          {recordSection === 'units' ? <AdminUnits token={token} units={units} onChanged={refresh} onSessionExpired={onSessionExpired} /> : null}
          {recordSection === 'personnel' ? <AdminPersonnel token={token} units={units} importRevision={importRevision} onChanged={refresh} onSessionExpired={onSessionExpired} /> : null}
          {recordSection === 'missions' ? <AdminMissions token={token} units={units} currentWeek={campaign.week} importRevision={importRevision} onChanged={refresh} onSessionExpired={onSessionExpired} /> : null}
          {recordSection === 'imports' ? (
            <section className="space-y-4">
              <h2 className="font-heading font-bold text-brand-900 text-lg">ورود گروهی از اکسل یا CSV</h2>
              <div className="grid gap-6 lg:grid-cols-3">
                <ImportBox
                  token={token}
                  endpoint="/api/admin/teams"
                  title="واحدها و کارگاه‌ها"
                  columns="شناسه (انگلیسی)، نام"
                  example={'golbahar,مجتمع گلبهار\ntechnical-office,دفتر فنی ستاد'}
                  onImported={refreshAfterImport}
                />
                <ImportBox
                  token={token}
                  endpoint="/api/admin/employees"
                  title="پرسنل"
                  columns={`کد پرسنلی، نام، شناسه واحد/کارگاه، رمز ۶ تا ۸ رقمی (اختیاری؛ برای نفر جدید خالی = ساخت خودکار، برای نفر موجود خالی = رمز قبلی بماند؛ ستون رمز را می‌توانید کلاً حذف کنید)، واحد سازمانی: ${DEPARTMENTS.map((d) => `${d.value} (${d.label})`).join('، ')}، ستون ششم «مدیر» برای مدیران و سرپرستان`}
                  example={'1001,علی رضایی,golbahar,482193,plants\n1002,مریم احمدی,hq-finance,739051,finance,مدیر'}
                  onImported={refreshAfterImport}
                />
                <ImportBox
                  token={token}
                  endpoint="/api/admin/missions"
                  title="امتیاز ماموریت‌ها"
                  columns="کد پرسنلی یا team:شناسه‌واحد، هفته، امتیاز (منفی برای اصلاح)، توضیح"
                  example={'1001,2,40,ثبت کامل گزارش روزانه کارگاه\nteam:golbahar,2,25,ثبت ۱۰۰٪ داده GPS'}
                  onImported={refreshAfterImport}
                />
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {section === 'content' ? (
        <>
          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6" aria-labelledby="admin-activities">
            <h2 id="admin-activities" className="font-heading font-bold text-brand-900 text-lg mb-4">
              دوره‌ها و کلاس‌ها
            </h2>
            {activities.length === 0 ? (
              <p className="text-sm text-muted-foreground mb-6">هنوز دوره یا کلاسی ثبت نشده است.</p>
            ) : (
              <ul className="divide-y divide-border mb-6">
                {activities.map((activity) => (
                  <li key={activity.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium text-brand-900">{activity.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {activityKind(activity.kind).label} · هفته {faNumber(activity.week)} ·{' '}
                        {faNumber(activity.points)} رادکوین · {faNumber(activity.approved)} نفر تأییدشده
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(`/api/admin/activities/${activity.id}/delete`, `«${activity.title}» و همه تأییدها و امتیازهای آن حذف شود؟`)}
                      className="p-2 text-muted-foreground hover:text-destructive"
                      aria-label={`حذف ${activity.title}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <ActivityForm token={token} onAdded={refresh} />
          </section>

          <section className="bg-card rounded-2xl border border-border p-5 sm:p-6" aria-labelledby="admin-quizzes">
            <h2 id="admin-quizzes" className="font-heading font-bold text-brand-900 text-lg mb-4">
              کوییزها
            </h2>
            {quizzes.length === 0 ? (
              <p className="text-sm text-muted-foreground">هنوز کوییزی ثبت نشده است.</p>
            ) : (
              <ul className="divide-y divide-border mb-6">
                {quizzes.map((quiz) => (
                  <li key={quiz.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium text-brand-900">{quiz.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        هفته {faNumber(quiz.week)} · {faNumber(quiz.questionCount)} سؤال · {faNumber(quiz.points)}{' '}
                        رادکوین · {faNumber(quiz.attempts)} شرکت‌کننده
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(`/api/admin/quizzes/${quiz.id}/delete`, `کوییز «${quiz.title}» و همه پاسخ‌ها و امتیازهای آن حذف شود؟`)}
                      className="p-2 text-muted-foreground hover:text-destructive"
                      aria-label={`حذف کوییز ${quiz.title}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <QuizForm token={token} onAdded={refresh} />
          </section>
        </>
      ) : null}

      {section === 'store' ? (
        <>
          <AdminStore token={token} rewards={rewards} pending={pendingRedemptions} onChanged={refresh} />

          <AdminPeople token={token} />
        </>
      ) : null}
    </div>
  );
}
