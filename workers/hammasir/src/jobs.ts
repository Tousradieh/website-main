import type { AdminJobPosition, JobPosition, JobStatus } from '../../../lib/types';
import { ERRORS, HttpError, readJson, type Env } from './http';

type JobContent = Omit<JobPosition, 'id'>;

interface JobRow {
  id: string;
  status: JobStatus;
  content: string;
}

function jobPosition({ id, content }: Pick<JobRow, 'id' | 'content'>): JobPosition {
  return { ...(JSON.parse(content) as JobContent), id };
}

function adminJob(row: JobRow): AdminJobPosition {
  return { ...jobPosition(row), status: row.status };
}

export async function listJobs(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT id, content FROM job_positions WHERE status = 'published' ORDER BY created_at DESC, id",
  ).all<Pick<JobRow, 'id' | 'content'>>();
  return { ok: true, jobs: results.map(jobPosition) };
}

export async function listAdminJobs(env: Env) {
  const { results } = await env.DB.prepare(
    'SELECT id, status, content FROM job_positions ORDER BY created_at DESC, id',
  ).all<JobRow>();
  return { ok: true, jobs: results.map(adminJob) };
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, `لطفاً «${label}» را وارد کنید.`);
  }
  return value.trim();
}

function items(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || !value.length) {
    throw new HttpError(400, `برای «${label}» دست‌کم یک مورد وارد کنید.`);
  }
  return value.map((item) => text(item, label));
}

function jobContent(body: Record<string, unknown>): JobContent {
  const title = text(body.title, 'عنوان شغلی');
  const department = text(body.department, 'واحد سازمانی');
  const location = text(body.location, 'شهر');
  const description = text(body.description, 'خلاصه آگهی');
  if (!Array.isArray(body.responsibilitySections) || !body.responsibilitySections.length) {
    throw new HttpError(400, 'دست‌کم یک بخش برای شرح وظایف وارد کنید.');
  }
  const responsibilitySections = body.responsibilitySections.map((section) => {
    if (!section || typeof section !== 'object') throw new HttpError(400, ERRORS.badRequest);
    return {
      title: text(section.title, 'عنوان بخش وظایف'),
      items: items(section.items, 'شرح وظایف'),
    };
  });
  const requirements = items(body.requirements, 'شرایط احراز');
  const type = body.type === undefined ? undefined : text(body.type, 'نوع همکاری');
  const software = body.software === undefined ? undefined : items(body.software, 'مهارت‌های نرم‌افزاری');
  return { title, department, location, description, responsibilitySections, requirements, type, software };
}

export async function createJob(env: Env, request: Request) {
  const body = await readJson<Record<string, unknown>>(request);
  const id = body.id;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) {
    throw new HttpError(400, ERRORS.badRequest);
  }
  const content = JSON.stringify(jobContent(body));
  const created = await env.DB.prepare(
    "INSERT INTO job_positions (id, status, content, created_at) VALUES (?, 'published', ?, ?) ON CONFLICT(id) DO NOTHING RETURNING id, status, content",
  ).bind(id, content, Date.now()).first<JobRow>();
  if (created) return { ok: true, job: adminJob(created) };

  const existing = await env.DB.prepare('SELECT id, status, content FROM job_positions WHERE id = ?')
    .bind(id).first<JobRow>();
  if (existing?.content === content) return { ok: true, job: adminJob(existing) };
  throw new HttpError(409, 'این آگهی قبلاً ثبت شده است. فهرست را به‌روز کنید و آگهی را از آنجا ویرایش کنید.');
}

export async function editJob(env: Env, request: Request, id: string) {
  const body = await readJson<Record<string, unknown>>(request);
  const content = JSON.stringify(jobContent(body));
  const row = await env.DB.prepare(
    'UPDATE job_positions SET content = ? WHERE id = ? RETURNING id, status, content',
  ).bind(content, id).first<JobRow>();
  if (!row) throw new HttpError(404, ERRORS.notFound);
  return { ok: true, job: adminJob(row) };
}

export async function setJobStatus(env: Env, request: Request, id: string) {
  const { status } = await readJson<{ status?: unknown }>(request);
  if (status !== 'published' && status !== 'closed') throw new HttpError(400, ERRORS.badRequest);
  const row = await env.DB.prepare(
    'UPDATE job_positions SET status = ? WHERE id = ? RETURNING id, status, content',
  ).bind(status, id).first<JobRow>();
  if (!row) throw new HttpError(404, ERRORS.notFound);
  return { ok: true, job: adminJob(row) };
}
