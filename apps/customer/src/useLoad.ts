import { useCallback, useEffect, useRef, useState } from "react";

// what each screen showed last, so it opens at once and refreshes behind; emptied on sign out
const seen = new Map<string, unknown>();
export const clearLoaded = () => seen.clear();

/**
 * Runs an async loader on mount and on `reload()`. `error` is a plain sentence, never a raw error. With a `key`, the screen starts with
 * what it showed last time while the new figures are fetched. Do not give a key to a screen that fills a form from the data.
 */
export function useLoad<T>(loader: () => Promise<T>, key?: string) {
  const [data, setData] = useState<T | undefined>(() => (key ? (seen.get(key) as T | undefined) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const reload = useCallback(async () => {
    // only the newest load may change the screen, so two overlapping loads cannot leave old data on top
    const mine = ++latest.current;
    setLoading(true);
    try {
      const result = await loader();
      if (mounted.current && mine === latest.current) { if (key) seen.set(key, result); setData(result); setError(null); }
    } catch (e) {
      console.warn("load failed", e);
      if (mounted.current && mine === latest.current) setError("We could not load this. Please check your connection and try again.");
    } finally {
      if (mounted.current && mine === latest.current) setLoading(false);
    }
    // the loader is a module-level function, captured once on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}
