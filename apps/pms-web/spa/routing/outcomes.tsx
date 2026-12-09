// The outcomes a route can end in, as OutcomePage (CMP-71): a bad link, a pause, maintenance, or no answer (09 §3.10,
// §4.1, §9.5). Their words and the error mapping are ./routeOutcomes.ts.
import { Button, OutcomePage, announce } from '@pms/ui';
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { type ReactNode, useEffect, useState } from 'react';
import type { ApiClient } from '../apiClient.ts';
import { TRY_AGAIN } from './copy.ts';
import { focusPageHeading } from './routeChange.ts';
import { ROUTE_OUTCOMES, routeOutcome } from './routeOutcomes.ts';
import { checkService } from './service.ts';
import { documentTitle, pageTitle } from './titles.ts';

/** A bad link, and every route or record the person can't use at all (UX-16). */
export function NotFoundPage(): ReactNode {
  const { title, body } = ROUTE_OUTCOMES['not-found'];
  return <OutcomePage title={title}>{body}</OutcomePage>;
}

export interface TryAgainProps {
  run: () => Promise<unknown>;
  /** Another name where the notice bar's "Try again", which asks only whether the PMS answers, may show too. */
  label?: string;
  pendingLabel?: string;
}

/** A "Try again" that waits, with its pending name, for whatever it runs: a route's loading, or a region's. */
export function TryAgain({ run, label = TRY_AGAIN.label, pendingLabel = TRY_AGAIN.pending }: TryAgainProps): ReactNode {
  const [pending, setPending] = useState(false);
  return (
    <Button
      isPending={pending}
      pendingLabel={pendingLabel}
      onPress={() => {
        setPending(true);
        void run().finally(() => setPending(false));
      }}
    >
      {label}
    </Button>
  );
}

/** Every route's error page. Try again runs the route's loading again, once, at the person's request. */
export function RouteErrorPage({ error }: Pick<ErrorComponentProps, 'error'>): ReactNode {
  const router = useRouter();
  const outcome = routeOutcome(error);
  const { title, body } = ROUTE_OUTCOMES[outcome];
  // a pause ends at 05:30 IST, and a bad link stays bad: trying again now can't help (09 §3.10)
  const retry = outcome === 'unreachable' || outcome === 'maintenance';
  return (
    <OutcomePage title={title} actions={retry ? <TryAgain run={() => router.invalidate()} /> : null}>
      {body}
    </OutcomePage>
  );
}

/**
 * Maintenance (MAINTENANCE, 08 §15.3, or the session's `locked` mode) replaces the page in the shell (11 §11.7 rule
 * 5). While it is up it names the page, after each route render too, since the route beneath still changes. When it
 * arrives on an open page it acts like a route change: focus to its title, and the title announced (11 §15.2); on the
 * first page of a visit it moves nothing, like any first page. Try again asks the health check; an answer ends
 * maintenance in the system store, and the page comes back with its own name.
 */
export function MaintenancePage({ api, arrived }: { api: ApiClient; arrived: boolean }): ReactNode {
  const router = useRouter();
  const { title, body } = ROUTE_OUTCOMES.maintenance;
  const [arrivedOnOpenPage] = useState(arrived); // as it was when the page was replaced
  useEffect(() => {
    const name = () => {
      document.title = documentTitle(title);
    };
    name();
    const stop = router.subscribe('onRendered', name); // after followRouteChanges, which subscribed first
    return () => {
      stop();
      document.title = documentTitle(pageTitle(router));
    };
  }, [router, title]);
  useEffect(() => {
    if (!arrivedOnOpenPage) return;
    focusPageHeading();
    announce(title);
  }, [arrivedOnOpenPage, title]);
  return (
    <OutcomePage title={title} actions={<TryAgain run={() => checkService(api)} />}>
      {body}
    </OutcomePage>
  );
}
