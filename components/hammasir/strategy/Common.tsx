import { useEffect, useState, type ReactNode } from 'react';
import { hammasirApi } from '@/lib/hammasir';
export const missing = 'هنوز تعیین نشده';
export const undefinedMapping = 'هنوز تعریف نشده';
export const statusLabel = (s: string) =>
  ({ draft: 'پیش‌نویس', unconfirmed: 'نیازمند تأیید', approved: 'مصوب' })[s] ?? s;
export const Code = ({ children }: { children: ReactNode }) => (
  <bdi className="st-code" dir="ltr">
    {children}
  </bdi>
);
export const Empty = ({ children = undefinedMapping }: { children?: ReactNode }) => (
  <p className="st-muted">{children}</p>
);
export const digits = (v: number) => v.toLocaleString('fa-IR');
export function Fields({ entries }: { entries: (readonly [string, ReactNode])[] }) {
  return (
    <dl className="st-fields">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value ?? missing}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Sources({
  items,
}: {
  items: {
    document: string;
    table: number | null;
    page: number | null;
    section: string | null;
    note: string | null;
  }[];
}) {
  return (
    <details>
      <summary>منابع و ارجاع‌ها</summary>
      {items.length ? (
        <ul>
          {items.map((s, i) => (
            <li key={i}>
              <bdi>{s.document}</bdi>
              {s.table != null && ' · جدول ' + digits(s.table)}
              {s.section && ' · بخش ' + s.section}
              {s.page != null && ' · صفحه ' + digits(s.page)} {s.note}
            </li>
          ))}
        </ul>
      ) : (
        <Empty />
      )}
    </details>
  );
}
export type Access = { token: string; onExpired: () => void; onDenied?: () => void; admin?: boolean };
export function Load<T>({
  path,
  access,
  children,
}: {
  path: string;
  access: Access;
  children: (data: T) => ReactNode;
}) {
  const { token, onExpired, onDenied, admin } = access;
  const endpoint = (admin ? '/api/admin/strategy' : '/api/strategy') + path;
  const [result, setResult] = useState<{ path: string; token: string; data?: T; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void hammasirApi<T>(endpoint, { token }).then((r) => {
      if (!live) return;
      if (r.ok) setResult({ path, token, data: r });
      else if (r.status === 401) onExpired();
      else if (r.status === 403 && onDenied) onDenied();
      else setResult({ path, token, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [endpoint, path, token, onExpired, onDenied, attempt]);
  if (result?.path !== path || result.token !== token) return <p role="status">در حال دریافت اطلاعات…</p>;
  if (result.error || !result.data)
    return (
      <div role="alert">
        {result.error}{' '}
        <button
          onClick={() => {
            setResult(null);
            setAttempt((n) => n + 1);
          }}
        >
          تلاش دوباره
        </button>
      </div>
    );
  return children(result.data);
}
export function detailPath(kind: string, id: string, version: string) {
  return (
    '/' + kind + (id ? '/' + encodeURIComponent(id) : '') + '?version=' + encodeURIComponent(version)
  );
}
