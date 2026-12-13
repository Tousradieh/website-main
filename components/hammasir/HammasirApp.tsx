'use client';

import { useCallback, useEffect, useState } from 'react';
import { BookOpenCheck, Compass, ClipboardCheck, Gift, LogOut, Trophy, Users, Wallet } from 'lucide-react';
import { useHammasirData } from '@/hooks/useHammasirData';
import { useStoredToken } from '@/hooks/useStoredToken';
import { cn } from '@/lib/utils';
import { HAMMASIR_APP_ID, hammasirApi, sessionToken, type PortalAccess, type PortalFeatures } from '@/lib/hammasir';
import dynamic from 'next/dynamic';
import { changeHash, strategyHref, usePortalHash } from './strategy/navigation';
import LoginForm from './LoginForm';
import StatusPanel from './StatusPanel';
import LearnPanel from './LearnPanel';
import MissionsPanel from './MissionsPanel';
import StorePanel from './StorePanel';
import LeaderboardPanel from './LeaderboardPanel';
import TeamPanel from './TeamPanel';
import PanelState from './PanelState';

const Explorer = dynamic(() => import('./strategy/Explorer'));

const TABS = [
  { id: 'status', label: 'وضعیت من', icon: Wallet },
  { id: 'learn', label: 'آموزش', icon: BookOpenCheck },
  { id: 'missions', label: 'ماموریت‌ها', icon: ClipboardCheck },
  { id: 'store', label: 'جوایز', icon: Gift },
  { id: 'league', label: 'لیگ', icon: Trophy },
  { id: 'strategy', label: 'استراتژی سازمان', icon: Compass, strategyOnly: true },
  { id: 'team', label: 'تیم من', icon: Users, managersOnly: true },
] as const;

type TabId = (typeof TABS)[number]['id'];
const GUIDE_HASH = /^#strategy(?:\/|$)/;

function useAccessRefresh(refresh: () => void) {
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 30_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);
}

function PortalNotice({ children }: { children: string }) {
  return <p role="status" className="rounded-2xl border border-border bg-card p-6 text-brand-900">{children}</p>;
}

export default function HammasirApp() {
  // undefined = not read from storage yet (avoids a login-form flash on reload).
  const token = useStoredToken(sessionToken);

  const signOut = useCallback(() => {
    const current = sessionToken.get();
    if (current) void hammasirApi('/api/logout', { token: current, body: {} });
    sessionToken.set(null);
  }, []);

  if (token === undefined) return null;
  if (!token) return <SignedOutApp />;
  return <SignedInApp key={token} token={token} onSignOut={signOut} />;
}

function SignedOutApp() {
  const { data, error, reload } = useHammasirData<{ features: PortalFeatures }>('/api/status');
  useAccessRefresh(reload);
  if (!data || error) return <PanelState error={error} onRetry={reload} />;
  if (!data.features.campaign && !data.features.strategy) {
    return <PortalNotice>دسترسی پرسنل فعلاً غیرفعال است.</PortalNotice>;
  }
  return <LoginForm onSignIn={(value) => sessionToken.set(value)} onUnavailable={reload} />;
}

function SignedInApp({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const [localTab, setTab] = useState<TabId>('status');
  const hash = usePortalHash();
  const { data: access, error, reload } = useHammasirData<PortalAccess>('/api/access', token, onSignOut);
  useAccessRefresh(reload);
  if (!access || error) return <PanelState error={error} onRetry={reload} />;
  const { features, canAccessGuide, isManager } = access;
  const wantsGuide = GUIDE_HASH.test(hash);
  const tab = wantsGuide || !features.campaign ? 'strategy' : localTab === 'team' && !isManager ? 'status' : localTab;
  const tabs = TABS.filter((item) => 'strategyOnly' in item
    ? canAccessGuide
    : features.campaign && (!('managersOnly' in item) || isManager));

  return (
    <div id={HAMMASIR_APP_ID} className="scroll-mt-24">
      <div className="flex items-start gap-2 mb-6">
        {tabs.length ? <nav
          className={cn(
            'flex-1 grid grid-cols-3 gap-1 rounded-xl bg-card border border-border p-1',
            tabs.length === 1 ? 'grid-cols-1' : tabs.length > 6 ? 'sm:grid-cols-7' : tabs.length > 5 ? 'sm:grid-cols-6' : 'sm:grid-cols-5',
          )}
          aria-label="بخش‌های کمپین"
        >
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'strategy') changeHash(strategyHref('map'));
                else { setTab(id); if (tab === 'strategy') changeHash(''); }
              }}
              aria-current={tab === id ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs sm:text-sm font-medium transition-colors',
                tab === id ? 'bg-brand-800 text-white' : 'text-brand-900 hover:bg-brand-50',
              )}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav> : <div className="flex-1" />}
        <button
          type="button"
          onClick={onSignOut}
          className="shrink-0 rounded-xl border border-border bg-card p-3 text-muted-foreground hover:text-destructive transition-colors"
          aria-label="خروج"
          title="خروج"
        >
          <LogOut size={18} aria-hidden="true" />
        </button>
      </div>

      {tab === 'strategy' && (canAccessGuide
        ? <Explorer hash={wantsGuide ? hash : strategyHref('map')} access={{ token, onExpired: onSignOut, onDenied: reload }} />
        : <PortalNotice>{features.strategy
          ? 'مجوز مشاهده این نسخه استراتژی را ندارید.'
          : features.campaign ? 'راهنمای استراتژی فعلاً برای پرسنل غیرفعال است.' : 'دسترسی پرسنل فعلاً غیرفعال است.'}</PortalNotice>)}
      {tab === 'status' ? <StatusPanel token={token} onSessionExpired={onSignOut} /> : null}
      {tab === 'learn' ? <LearnPanel token={token} onSessionExpired={onSignOut} /> : null}
      {tab === 'missions' ? <MissionsPanel token={token} onSessionExpired={onSignOut} /> : null}
      {tab === 'store' ? <StorePanel token={token} onSessionExpired={onSignOut} /> : null}
      {tab === 'league' ? <LeaderboardPanel token={token} onSessionExpired={onSignOut} /> : null}
      {tab === 'team' && isManager ? <TeamPanel token={token} onSessionExpired={onSignOut} /> : null}
    </div>
  );
}
