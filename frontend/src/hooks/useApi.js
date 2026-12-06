import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api/client';

/**
 * Small data-fetching hook: runs `fetcher` whenever `deps` change, ignores
 * responses from stale requests, and exposes refetch/setData for optimistic
 * updates.
 */
export function useApi(fetcher, deps = [], { enabled = true, keepPrevious = true } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const requestId = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fetcher, deps);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    if (!keepPrevious) setData(null);
    try {
      const result = await run();
      if (id === requestId.current) setData(result);
      return result;
    } catch (err) {
      if (id === requestId.current) setError(errorMessage(err));
      return undefined;
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [run, keepPrevious]);

  useEffect(() => {
    if (enabled) load();
    else setLoading(false);
  }, [load, enabled]);

  return { data, error, loading, refetch: load, setData };
}
