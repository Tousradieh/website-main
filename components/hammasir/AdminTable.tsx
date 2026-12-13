import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export default function AdminTable({ label, columns, children, empty, className }: {
  label: string;
  columns: string[];
  children?: ReactNode;
  empty?: string;
  className?: string;
}) {
  const hasActions = columns[columns.length - 1] === '';
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        'max-w-full overflow-x-auto rounded-xl border border-border focus-visible:outline-2 focus-visible:outline-brand-700',
        className,
      )}
    >
      <table className={cn(
        'w-full min-w-[28rem] text-start text-sm [&_td]:px-3 [&_td]:py-3 [&_td]:align-middle [&_td]:[overflow-wrap:anywhere]',
        hasActions && !empty && '[&_td:last-child]:sticky [&_td:last-child]:end-0 [&_td:last-child]:w-px [&_td:last-child]:border-s [&_td:last-child]:border-border [&_td:last-child]:bg-card',
      )}>
        <thead className="bg-brand-50 text-brand-900">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className={cn('px-3 py-3 text-start text-xs font-semibold', !column && 'sticky end-0 bg-brand-50')}>
                {column || <span className="sr-only">عملیات</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {empty ? <tr><td colSpan={columns.length} className="text-center text-muted-foreground">{empty}</td></tr> : children}
        </tbody>
      </table>
    </div>
  );
}
