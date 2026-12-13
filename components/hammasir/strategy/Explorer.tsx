'use client';
import { useCallback, useState } from 'react';
import { Compass, GitBranch, UsersRound } from 'lucide-react';
import type { VersionedGraph as Graph } from '@/lib/strategy/types';
import { Code, Load, type Access } from './Common';
import StrategyMap from './Map';
import Unit from './Unit';
import Overview from './Overview';
import { parseRoute, strategyHref } from './navigation';
import './strategy.css';

const views = [
  ['overview', 'کلیات استراتژی', Compass],
  ['map', 'نقشه استراتژی', GitBranch],
  ['unit', 'نقش من در استراتژی', UsersRound],
] as const;
export default function Explorer({ hash, access }: { hash: string; access: Access }) {
  const route = parseRoute(hash);
  const [denied, setDenied] = useState(false);
  const refreshAccess = access.onDenied;
  const onDenied = useCallback(() => {
    setDenied(true);
    refreshAccess?.();
  }, [refreshAccess]);
  const scopedAccess = { ...access, onDenied };
  return (
    <section className="strategy-explorer" dir="rtl" aria-label="استراتژی سازمان">
      {denied ? (
        <p role="alert">مجوز مشاهده این نسخه استراتژی را ندارید.</p>
      ) : (
        <Load<{ graph: Graph }> key={route.view} path="/graph" access={scopedAccess}>
          {({ graph: g }) => (
            <>
              <header className="st-header">
                <div>
                  <p>{access.admin ? 'مدیریت / راهنمای استراتژی' : 'استراتژی سازمان'}</p>
                  <h2>{views.find(([id]) => id === route.view)?.[1] ?? 'استراتژی سازمان'}</h2>
                </div>
                <div className="st-version">
                  <strong>{g.status === 'draft' ? 'پیش‌نویس – نیازمند تأیید' : 'نسخه مصوب'}</strong>
                  <small>
                    نسخه <Code>{g.version}</Code>
                  </small>
                </div>
              </header>
              <nav className="st-tabs" aria-label="بخش‌های استراتژی">
                {views.map(([id, label, Icon]) => (
                  <a href={strategyHref(id)} key={id} aria-current={route.view === id ? 'page' : undefined}>
                    <Icon size={17} />
                    {label}
                  </a>
                ))}
              </nav>
              {route.view === 'map' ? (
                <StrategyMap g={g} route={route} access={scopedAccess} />
              ) : route.view === 'unit' ? (
                <Unit graph={g} route={route} access={scopedAccess} />
              ) : route.view === 'overview' ? (
                <Overview graph={g} access={scopedAccess} />
              ) : (
                <p role="alert">بخش درخواست‌شده پیدا نشد.</p>
              )}
            </>
          )}
        </Load>
      )}
    </section>
  );
}
