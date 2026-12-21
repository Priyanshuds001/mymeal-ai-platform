import { useCallback, useEffect, useRef, useState } from "react";

/** Runs an async loader on mount and on `reload()`. `error` is a plain sentence, never a raw error. */
export function useLoad<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(undefined);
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
      if (mounted.current && mine === latest.current) { setData(result); setError(null); }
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
