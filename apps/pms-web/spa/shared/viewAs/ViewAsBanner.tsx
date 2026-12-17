// The shell's bar while an admin views as someone (API-347): persistent, clearly not an ordinary banner, and it names
// who is really signed in. Under the header like the other banners, so it is in the first paint and never moves the
// page. It is a function returning the Banner element, not a component, because the shell's BannerStack reads its
// children's kinds and takes Banner elements only (as `environmentBanner()` in routing/shell.tsx does). The kit has no
// "viewing as" kind, so it uses `acting-for`, the kit's kind for being someone else. It is the kit's calm banner as it is: the info tone, a
// hairline edge and regular weight, an eye before the words and one quiet button after them. It says the three things a person needs, once:
// who is viewed, that it is view only, and when it ends. (The top bar has no chip repeating it.)
//
// Wire it in routing/shell.tsx: banners={<>{environmentBanner()}{viewAsBanner(session, api)}</>}, importing from
// '../shared/viewAs/ViewAsBanner.tsx' (not the folder's index, which reaches the shell back: a circular import).
import { Banner, Button, Icon, SkeletonBar, toast, useClipped } from '@pms/ui';
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import type { Session } from '@pms/contracts/api';
import { ApiError, type ApiClient } from '../../apiClient.ts';
import { VIEW_AS, VIEW_ONLY_REASON_ID } from './copy.ts';
import { viewAsNavigation } from './navigation.ts';
import { stopViewing } from './requests.ts';
import styles from './views.module.css';

/** How often the countdown looks at the clock: often enough that a minute never lingers, rare enough to cost nothing. */
const TICK_MS = 10_000;

/** Whole minutes left, rounded up so the last minute reads "1 min left" and never "0 min left". Never below 0. */
export function minutesLeft(expiresAt: string, nowMs: number): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - nowMs) / 60_000));
}

/** The viewings this page load has already left: a second bar (the layout is drawn twice, while loading and loaded) never navigates again. */
const left = new Set<string>();

/**
 * The time left, in a box of fixed width so a changing number never moves the words around it. No live region: a
 * countdown that speaks every minute would talk over the page. At zero the server already treats the admin as
 * themselves, so the page leaves for the people page, where a fresh load shows them as themselves.
 */
function TimeLeft({ expiresAt }: { expiresAt: string }): ReactElement {
  const [now, setNow] = useState(() => Date.now());
  const minutes = minutesLeft(expiresAt, now);
  const gone = useRef(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (minutes > 0 || gone.current || left.has(expiresAt)) return;
    gone.current = true;
    left.add(expiresAt);
    viewAsNavigation.go(VIEW_AS.exitPath);
  }, [minutes, expiresAt]);
  return <span className={styles.time}>{VIEW_AS.banner.timeLeft(minutes)}</span>;
}

/** Ends the viewing (API-348), then loads the people page afresh: the admin is themselves again. */
function ExitButton({ api, name }: { api: ApiClient; name: string | null }): ReactElement {
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="sm"
      {...(pending || name === null ? {} : { 'aria-label': VIEW_AS.banner.exitAs(name) })} // while busy the name is the pending label's
      isPending={pending}
      pendingLabel={VIEW_AS.banner.exiting}
      onPress={() => {
        setPending(true);
        stopViewing(api)
          .catch((error: unknown) => {
            // no answer and a session that ended are the shell's to say; a refusal it does not say is a toast
            if (error instanceof ApiError && (error.kind === 'rejected' || error.kind === 'contract')) toast.error(VIEW_AS.banner.exitFailed);
            setPending(false); // the button is free to press again
          });
      }}
    >
      {VIEW_AS.banner.exit}
    </Button>
  );
}

/**
 * The bar's words. Below 1024 px they have a box of exactly two lines, so the bar's height does not depend on the name's length (the stand-in
 * before the name is known and the name itself take the same room); the words wrap in it, and only text that runs past line two says so
 * (`data-clipped`) and fades there.
 */
function Words({ name, children }: { name: string | null; children: ReactNode }): ReactElement {
  const box = useRef<HTMLSpanElement | null>(null);
  const clipped = useClipped(box, name, 'y');
  return (
    <span ref={box} className={styles.words} {...(clipped ? { 'data-clipped': '' } : {})}>
      {/* one item inside the words' box, so the box can hold it to two lines */}
      <span>{children}</span>
    </span>
  );
}

/** The bar itself: `name` is null until the session says who is viewed, and its place is held by a blank of about a name's width. */
function bar(name: string | null, expiresAt: string, api: ApiClient): ReactElement {
  return (
    <Banner kind="acting-for" data-view-as="" action={<ExitButton api={api} name={name} />}>
      <span className={styles.eye}>
        <Icon name="eye" />
      </span>
      <Words name={name}>
        <span id={VIEW_ONLY_REASON_ID}>
          {VIEW_AS.banner.viewingBefore}
          {name === null ? (
            <span className={styles.nameStand} aria-hidden="true">
              <SkeletonBar width="100%" />
            </span>
          ) : (
            name
          )}
          {VIEW_AS.banner.viewingAfter}
        </span>
        {VIEW_AS.banner.separator}
        <TimeLeft expiresAt={expiresAt} />
      </Words>
    </Banner>
  );
}

/**
 * The banner element, or null when nobody is viewing as someone. `session.person` is the viewed person (the whole
 * session is theirs); `session.viewingAs` is the admin.
 */
export function viewAsBanner(session: Pick<Session, 'person' | 'viewingAs'>, api: ApiClient): ReactElement | null {
  const viewing = session.viewingAs;
  if (viewing === null || viewing === undefined) return null;
  return bar(session.person.displayName, viewing.expiresAt, api);
}

/**
 * The same bar before the session has answered: drawn at its final height on the first paint from the page-shape hint (the viewing's end is
 * in it, the name is not), so the page is never pushed down when the session arrives. The name fills in then; nothing else changes.
 */
export function viewAsBannerFromHint(viewingUntil: string | null, api: ApiClient): ReactElement | null {
  return viewingUntil === null ? null : bar(null, viewingUntil, api);
}
