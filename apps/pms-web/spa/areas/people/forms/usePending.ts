import { useCallback, useEffect, useState } from 'react';

/**
 * A form inside a drawer says whether its write is running, so the drawer can refuse to be dismissed under it and its
 * footer's button can wait: the form reports with `useReportPending`, the drawer reads with `usePendingFlag`.
 */
export function usePendingFlag(): [pending: boolean, report: (pending: boolean) => void] {
  const [pending, setPending] = useState(false);
  const report = useCallback((next: boolean) => setPending(next), []);
  return [pending, report];
}

/** Reports a write's state to the drawer, and that it is over when the form goes. */
export function useReportPending(isPending: boolean, report: (pending: boolean) => void): void {
  useEffect(() => {
    report(isPending);
    return () => report(false);
  }, [isPending, report]);
}
