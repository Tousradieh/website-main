import { ERRORS, HttpError, readJson, type Env } from './http';

export interface PortalFeatures {
  campaign: boolean;
  strategy: boolean;
}

export const CAMPAIGN_PAUSED = 'کمپین هم‌مسیر توس فعلاً متوقف است.';
export const STRATEGY_PAUSED = 'راهنمای استراتژی فعلاً برای پرسنل غیرفعال است.';
export const PORTAL_PAUSED = 'دسترسی پرسنل فعلاً غیرفعال است.';

export async function readFeatures(env: Env): Promise<PortalFeatures> {
  const { results } = await env.DB.prepare('SELECT feature, enabled FROM hammasir_features')
    .all<{ feature: keyof PortalFeatures; enabled: number }>();
  const features: PortalFeatures = { campaign: false, strategy: false };
  for (const { feature, enabled } of results) features[feature] = enabled === 1;
  return features;
}

export async function saveFeature(env: Env, request: Request) {
  const { feature, enabled } = await readJson<{ feature?: unknown; enabled?: unknown }>(request);
  if ((feature !== 'campaign' && feature !== 'strategy') || typeof enabled !== 'boolean') {
    throw new HttpError(400, ERRORS.badRequest);
  }
  await env.DB.prepare(
    'INSERT INTO hammasir_features (feature, enabled) VALUES (?, ?) ON CONFLICT(feature) DO UPDATE SET enabled = excluded.enabled',
  ).bind(feature, Number(enabled)).run();
  return { ok: true, features: await readFeatures(env) };
}
