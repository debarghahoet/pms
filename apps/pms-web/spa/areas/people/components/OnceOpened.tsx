import { type ReactNode, Suspense, useState } from 'react';

/**
 * Mounts a lazy overlay the first time it is opened, and keeps it mounted after, so it can leave with its animation and
 * its code is fetched only when someone needs it. While the code arrives it shows nothing: an overlay is not part of the
 * page's boxes, so nothing moves.
 */
export function OnceOpened({ open, children }: { open: boolean; children: ReactNode }): ReactNode {
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  return seen ? <Suspense fallback={null}>{children}</Suspense> : null;
}
