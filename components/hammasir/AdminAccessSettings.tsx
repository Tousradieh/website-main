'use client';

import { useState } from 'react';
import { Compass, Flag } from 'lucide-react';
import { useHammasirData } from '@/hooks/useHammasirData';
import { hammasirApi, type PortalFeatures } from '@/lib/hammasir';
import { cn } from '@/lib/utils';
import PanelState from './PanelState';

const FEATURES = [
  { id: 'campaign', label: 'کمپین هم‌مسیر توس', description: 'آموزش‌ها، مأموریت‌ها، لیگ و جوایز برای پرسنل', icon: Flag },
  { id: 'strategy', label: 'راهنمای استراتژی پرسنل', description: 'نقشه و راهنمای استراتژی برای پرسنل دارای مجوز', icon: Compass },
] as const;

export default function AdminAccessSettings({ token, onSessionExpired }: {
  token: string;
  onSessionExpired: () => void;
}) {
  const { data, error, reload } = useHammasirData<{ features: PortalFeatures }>('/api/admin/features', token, onSessionExpired);
  const [saved, setSaved] = useState<PortalFeatures | null>(null);
  const [saving, setSaving] = useState<keyof PortalFeatures | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const features = saved ?? data?.features;

  const toggle = async (feature: keyof PortalFeatures) => {
    if (!features || saving) return;
    setSaving(feature);
    setSaveError(null);
    const result = await hammasirApi<{ features: PortalFeatures }>('/api/admin/features', {
      token,
      body: { feature, enabled: !features[feature] },
    });
    setSaving(null);
    if (result.ok) setSaved(result.features);
    else if (result.status === 401) onSessionExpired();
    else setSaveError(result.error);
  };

  return (
    <section aria-labelledby="admin-access" className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 id="admin-access" className="font-heading text-lg font-bold text-brand-900">دسترسی پرسنل</h2>
      {features ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {FEATURES.map(({ id, label, description, icon: Icon }) => (
            <div key={id} className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background p-4">
              <div className="flex min-w-0 items-start gap-3">
                <div className="hidden rounded-lg bg-brand-50 p-2 text-brand-800 sm:block">
                  <Icon size={20} aria-hidden="true" />
                </div>
                <div>
                  <h3 id={`access-${id}`} className="font-bold text-brand-900">{label}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-labelledby={`access-${id}`}
                aria-checked={features[id]}
                disabled={saving !== null}
                onClick={() => toggle(id)}
                className={cn(
                  'inline-flex min-w-20 shrink-0 items-center justify-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:opacity-70',
                  features[id] ? 'border-success/30 bg-success/10 text-success' : 'border-border bg-card text-muted-foreground',
                )}
              >
                <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                {saving === id ? 'در حال ثبت…' : features[id] ? 'فعال' : 'غیرفعال'}
              </button>
            </div>
          ))}
        </div>
      ) : <PanelState error={error} onRetry={reload} />}
      {saveError ? <p role="alert" className="text-sm text-destructive">{saveError}</p> : null}
    </section>
  );
}
