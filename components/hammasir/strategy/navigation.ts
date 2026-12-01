import { useSyncExternalStore } from 'react';
const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};
export const usePortalHash = () =>
  useSyncExternalStore(
    subscribe,
    () => location.hash,
    () => '',
  );
export type Destination = 'map' | 'overview' | 'unit';
export function strategyHref(view: Destination, values: Record<string, string> = {}) {
  const params = new URLSearchParams(Object.entries(values).filter(([, v]) => v));
  return '#strategy/' + view + (params.size ? '?' + params : '');
}
export function changeHash(hash: string, replace = false) {
  if (hash === location.hash) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', location.pathname + location.search + hash);
  window.dispatchEvent(new Event('hashchange'));
}
export function parseRoute(hash: string) {
  const [view, query] = hash.replace(/^#strategy\/?/, '').split('?');
  const params = new URLSearchParams(query);
  function update(patch: Record<string, string>, replace = false) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    changeHash(strategyHref(view as Destination, Object.fromEntries(next)), replace);
  }
  return { view: view || 'map', params, update };
}
export type Route = ReturnType<typeof parseRoute>;
