import data from './generated/snapshot.json';
import type { Snapshot } from '../../strategy/contract';
import type { Employee } from '../auth';
import { ERRORS, HttpError } from '../http';
import { edgeView, graphView, objectiveView, overviewView, unitView } from './views';

const { snapshot, revision } = data as { snapshot: Snapshot | null; revision: string | null };
export function canViewStrategy(employee: Employee, status = snapshot?.metadata.approval_status ?? 'draft') {
  return status === 'draft'
    ? employee.strategy_reviewer === 1
    : status === 'approved' && employee.is_manager === 1;
}
export function strategyRead(employee: Employee, request: Request) {
  if (!canViewStrategy(employee)) throw new HttpError(403, 'مجوز مشاهده این نسخه استراتژی را ندارید.');
  if (!snapshot || !revision)
    throw new HttpError(503, 'نسخه استراتژی در دسترس نیست. با مدیر سامانه تماس بگیرید.');
  const url = new URL(request.url);
  const [, , , kind, id, ...extra] = url.pathname.split('/');
  if (request.method !== 'GET' || extra.length) throw new HttpError(404, ERRORS.notFound);
  if (kind === 'graph' && !id) return { ok: true, graph: { ...graphView(snapshot), revision } };
  if (url.searchParams.get('version') !== revision)
    throw new HttpError(409, 'نسخه استراتژی تغییر کرده است. صفحه را دوباره باز کنید.');
  if (kind === 'overview' && !id) return { ok: true, overview: overviewView(snapshot) };
  const read = { objective: objectiveView, edge: edgeView, unit: unitView };
  if (id && Object.hasOwn(read, kind)) {
    const detail = read[kind as keyof typeof read](snapshot, id);
    if (detail) return { ok: true, detail };
  }
  throw new HttpError(404, ERRORS.notFound);
}
