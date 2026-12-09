// The shell's bar while an admin views as someone (API-347): persistent, clearly not an ordinary banner, and it names
// who is really signed in. Under the header like the other banners, so it is in the first paint and never moves the
// page. It is a function returning the Banner element, not a component, because the shell's BannerStack reads its
// children's kinds and takes Banner elements only (as `environmentBanner()` in routing/shell.tsx does). The kit has no
// "viewing as" kind, so it uses `acting-for`, the kit's kind for being someone else, and views.css gives it its look.
//
// Wire it in routing/shell.tsx: banners={<>{environmentBanner()}{viewAsBanner(session, api)}</>}, importing from
// '../shared/viewAs/ViewAsBanner.tsx' (not the folder's index, which reaches the shell back: a circular import).
import { Banner, Button } from '@pms/ui';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { WS_VIEWAS_ENDPOINTS, type Session } from '@pms/contracts/api';
import { type ApiClient, newIdempotencyKey } from '../../apiClient.ts';
import { VIEW_AS, VIEW_ONLY_REASON_ID } from './copy.ts';
import { viewAsNavigation } from './navigation.ts';
import styles from './views.module.css';

/** How often the countdown looks at the clock: often enough that a minute never lingers, rare enough to cost nothing. */
const TICK_MS = 10_000;

/** Whole minutes left, rounded up so the last minute reads "1 min left" and never "0 min left". Never below 0. */
export function minutesLeft(expiresAt: string, nowMs: number): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - nowMs) / 60_000));
}

/**
 * The time left, in a box of fixed width so a changing number never moves the words around it. No live region: a
 * countdown that speaks every minute would talk over the page. At zero the server already treats the admin as
 * themselves, so the page leaves for the people page, where a fresh load shows them as themselves.
 */
function TimeLeft({ expiresAt }: { expiresAt: string }): ReactElement {
  const [now, setNow] = useState(() => Date.now());
  const left = minutesLeft(expiresAt, now);
  const gone = useRef(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (left > 0 || gone.current) return;
    gone.current = true;
    viewAsNavigation.go(VIEW_AS.exitPath);
  }, [left]);
  return <span className={styles.time}>{VIEW_AS.banner.timeLeft(left)}</span>;
}

/** Ends the viewing (API-348), then loads the people page afresh: the admin is themselves again. */
function ExitButton({ api }: { api: ApiClient }): ReactElement {
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="sm"
      isPending={pending}
      pendingLabel={VIEW_AS.banner.exiting}
      onPress={() => {
        setPending(true);
        api
          .request(WS_VIEWAS_ENDPOINTS['API-348'], { idempotencyKey: newIdempotencyKey() })
          .then(() => viewAsNavigation.go(VIEW_AS.exitPath))
          // a failure is the shell's to say (no answer, a session that ended); the button is free to press again
          .catch(() => setPending(false));
      }}
    >
      {VIEW_AS.banner.exit}
    </Button>
  );
}

/**
 * The banner element, or null when nobody is viewing as someone. `session.person` is the viewed person (the whole
 * session is theirs); `session.viewingAs` is the admin.
 */
export function viewAsBanner(session: Pick<Session, 'person' | 'viewingAs'>, api: ApiClient): ReactElement | null {
  const viewing = session.viewingAs;
  if (viewing === null || viewing === undefined) return null;
  return (
    <Banner kind="acting-for" data-view-as="" action={<ExitButton api={api} />}>
      <span id={VIEW_ONLY_REASON_ID}>{VIEW_AS.banner.viewing(session.person.displayName)}</span> {VIEW_AS.banner.signedInAs(viewing.displayName)}{' '}
      <TimeLeft expiresAt={viewing.expiresAt} />
    </Banner>
  );
}
