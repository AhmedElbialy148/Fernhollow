'use client';

import { useCallback, useRef, useState, type RefObject } from 'react';

/**
 * Error state that can be read right after an awaited call.
 *
 * Callers do `if (!(await hook.delete(id))) show(hook.error)`. With plain state, that handler
 * still holds the error from before the request, so it showed a generic message instead of the
 * server's. Expose the ref through a getter: `get error() { return errorRef.current; }`.
 */
export function useLatestError(): [RefObject<string | null>, (message: string | null) => void] {
  const errorRef = useRef<string | null>(null);
  const [, rerender] = useState<string | null>(null);

  const setError = useCallback((message: string | null) => {
    errorRef.current = message;
    rerender(message);
  }, []);

  return [errorRef, setError];
}
