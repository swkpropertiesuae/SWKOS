import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api, ApiError, isAbortError } from './api';
import { onChange } from './live';

// Stale-while-revalidate memory cache: revisiting a screen paints instantly, then refreshes.
const cache = new Map<string, unknown>();
export const clearApiCache = () => cache.clear();

export function useApi<T>(path: string | null, opts: { pollMs?: number } = {}) {
  const [data, setData] = useState<T | undefined>(() => (path ? (cache.get(path) as T | undefined) : undefined));
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!data && !!path);
  const [refreshing, setRefreshing] = useState(false);
  const inflight = useRef<AbortController | null>(null);
  const lastPath = useRef<string | null>(path);

  useEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    inflight.current?.abort();
    const cached = path ? (cache.get(path) as T | undefined) : undefined;
    setData(cached);
    setError(null);
    setLoading(!!path && cached === undefined);
    setRefreshing(false);
  }, [path]);

  const load = useCallback(
    async (mode: 'refresh' | 'silent') => {
      if (!path) return;
      inflight.current?.abort();
      const ctrl = new AbortController();
      inflight.current = ctrl;
      if (mode === 'refresh') setRefreshing(true);
      try {
        const res = await api<T>(path, { signal: ctrl.signal });
        if (ctrl.signal.aborted || inflight.current !== ctrl) return;
        cache.set(path, res);
        setData(res);
        setError(null);
      } catch (err) {
        if (ctrl.signal.aborted || inflight.current !== ctrl || isAbortError(err)) return;
        setError(err instanceof ApiError ? err : new ApiError(String(err), 0));
      } finally {
        if (inflight.current === ctrl) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [path],
  );

  useEffect(() => () => inflight.current?.abort(), []);

  useFocusEffect(
    useCallback(() => {
      void load('silent');
      const off = onChange(() => void load('silent'));
      const t = opts.pollMs ? setInterval(() => void load('silent'), opts.pollMs) : undefined;
      return () => {
        off();
        clearInterval(t);
      };
    }, [load, opts.pollMs]),
  );

  const mutate = useCallback(
    (updater: (prev: T | undefined) => T | undefined) => {
      setData((prev) => {
        const next = updater(prev);
        if (path && next !== undefined) cache.set(path, next);
        return next;
      });
    },
    [path],
  );

  const refresh = useCallback(() => load('refresh'), [load]);
  const reload = useCallback(() => load('silent'), [load]);

  return { data, error, loading, refreshing, refresh, reload, mutate };
}
