import { useCallback, useEffect, useState } from 'react';
import { hammasirApi } from '@/lib/hammasir';

/** Loads a GET endpoint of the campaign API; a 401 calls onSessionExpired. */
export function useHammasirData<T>(path: string, token?: string, onSessionExpired?: () => void, revision?: number) {
  const [result, setResult] = useState<{ path: string; token?: string; data: T | null; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void hammasirApi<T>(path, { token }).then((response) => {
      if (!active) return;
      if (response.ok) setResult({ path, token, data: response, error: null });
      else if (response.status === 401 && onSessionExpired) onSessionExpired();
      else setResult((previous) => ({
        path,
        token,
        data: previous?.path === path && previous.token === token ? previous.data : null,
        error: response.error,
      }));
    });
    return () => {
      active = false;
    };
  }, [path, token, onSessionExpired, attempt, revision]);

  const current = result?.path === path && result.token === token ? result : null;
  const reload = useCallback(() => {
    setResult((previous) => previous?.error ? { ...previous, error: null } : previous);
    setAttempt((value) => value + 1);
  }, []);
  return { data: current?.data ?? null, error: current?.error ?? null, reload };
}
