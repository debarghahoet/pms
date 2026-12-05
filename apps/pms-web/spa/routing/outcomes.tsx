// The two outcomes the router itself can reach. TODO(AG-10, WI-LL-21 step 2): OutcomePage (CMP-71) replaces
// both, with AG-09's Button, once AG-01 marks WI-LL-21 reconciled (14 §5).
import { useRouter } from '@tanstack/react-router';

/** A bad link, and every route or record the person can't use at all (UX-16, 09 §9.5). */
export const NOT_FOUND_TITLE = 'Page not found';

export function NotFoundPage() {
  return (
    <>
      <h1>{NOT_FOUND_TITLE}</h1>
      <p>It may have moved, or you may not have access.</p>
    </>
  );
}

/** The route's code or data didn't arrive (09 §3.10, §9.5). Never a raw error or code (09 §9.5). */
export const ROUTE_ERROR_TITLE = "We can't reach the PMS right now";

export function RouteErrorPage() {
  const router = useRouter();
  return (
    <>
      <h1>{ROUTE_ERROR_TITLE}</h1>
      <p>
        <button type="button" onClick={() => void router.invalidate()}>
          Try again
        </button>
      </p>
    </>
  );
}
