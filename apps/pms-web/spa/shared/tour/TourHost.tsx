// The tours' host, mounted once in the signed-in shell (see the report's wiring notes). It takes `api` and `session`
// as props, as PersonMenu does, because the shell imports it: it reaches for nothing in the shell or the workspace
// context, so there is no import cycle.
//
// What it does. Once the person's preferences have been read it decides, once a page load, whether to offer a tour:
// the first one they have no record for, provided every tour before it was finished. The offer is a small dialog
// (Start the tour, Not now); nothing starts unasked. A tour that ends, by Done or by any other way, is recorded with
// its version, so it is offered once; a person who finishes one is offered the next they have not seen. Any tour can be
// started again at any time with `startTour`. Nothing is offered or started while an admin is viewing as someone,
// or on the sign-in pages. A tour that needs another page goes there first, and the kit's Tour waits for the page's
// landmarks.
import type { Session } from '@pms/contracts/api';
import { Button, Dialog, Tour, type TourOutcome } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ApiClient } from '../../apiClient.ts';
import { TOUR } from './copy.ts';
import { covers, recordOf, saveRecord, type TourRecord, tourPrefsQuery } from './prefs.ts';
import { publishTours, retractTours } from './store.ts';
import { TOURS, type TourDef, type TourId, toursFor } from './tours.ts';

export interface TourHostProps {
  api: ApiClient;
  session: Session;
  /** True while an admin views the app as someone: nothing is offered and nothing starts. The session's `viewingAs` says the same, so the shell need not pass this. */
  suppressed?: boolean;
}

type Phase = { kind: 'idle' } | { kind: 'offer'; id: TourId } | { kind: 'run'; id: TourId; index: number };
const IDLE: Phase = { kind: 'idle' };
type Records = Readonly<Partial<Record<TourId, TourRecord>>>;

/** The sign-in pages, which have no tour. The host is only mounted in the signed-in shell; this covers its last moments. */
const NO_TOUR_PATH = /^\/(sign-in|signed-out|session-ended)(\/|$)/;

/**
 * Whether the session says an admin is viewing as someone: `session.viewingAs` is set (API-347). Read here, not through
 * `shared/viewAs`, whose hook reaches the shell's context and so would make a cycle.
 */
export function isViewingAs(session: Pick<Session, 'viewingAs'>): boolean {
  return session.viewingAs !== null && session.viewingAs !== undefined;
}

/** The first tour to offer: one with no record for its version, once every tour before it was finished. */
export function nextToOffer(tours: readonly TourDef[], records: Records): TourDef | null {
  for (const tour of tours) {
    const record = records[tour.id] ?? null;
    if (!covers(record, tour)) return tour;
    if (record.outcome !== 'finished') return null; // someone who dismissed a tour is not pressed with the rest
  }
  return null;
}

export function TourHost({ api, session, suppressed = false }: TourHostProps): ReactNode {
  const router = useRouter();
  const { pathname } = useLocation();
  const quiet = suppressed || isViewingAs(session) || NO_TOUR_PATH.test(pathname);
  const tours = useMemo(() => (quiet ? [] : toursFor(session.capabilities)), [quiet, session.capabilities]);
  const ids = useMemo(() => tours.map((tour) => tour.id), [tours]);

  const prefs = useQuery({ ...tourPrefsQuery(api), enabled: !quiet });
  const [saved, setSaved] = useState<Records>({});
  const records = useMemo<Records>(() => {
    const found: Partial<Record<TourId, TourRecord>> = {};
    for (const tour of Object.values(TOURS)) {
      const record = saved[tour.id] ?? recordOf(prefs.data?.[tour.prefKey]);
      if (record !== null && record !== undefined) found[tour.id] = record;
    }
    return found;
  }, [prefs.data, saved]);

  const [phase, setPhase] = useState<Phase>(IDLE);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const decided = useRef(false);
  const lastOffer = useRef<TourId>('everyone');
  if (phase.kind === 'offer') lastOffer.current = phase.id;

  const remember = useCallback(
    (tour: TourDef, outcome: TourRecord['outcome']): Records => {
      const record: TourRecord = { version: tour.version, outcome };
      setSaved((now) => ({ ...now, [tour.id]: record }));
      // a failed write leaves the person unremembered next time, and the shell already says if the network is down
      saveRecord(api, tour, outcome).catch(() => undefined);
      return { ...records, [tour.id]: record };
    },
    [api, records],
  );

  /** To the step's page, if it names one and the person is not on it. A failed navigation leaves them where they are. */
  const goTo = useCallback(
    async (route: string | undefined): Promise<void> => {
      if (route === undefined || router.state.location.pathname === route) return;
      try {
        await router.navigate({ href: route });
      } catch {
        // the tour goes on: a step whose page is not there is skipped quietly
      }
    },
    [router],
  );

  const begin = useCallback(
    async (id: TourId): Promise<void> => {
      await goTo(TOURS[id].steps[0]?.route);
      setPhase({ kind: 'run', id, index: 0 });
    },
    [goTo],
  );

  const change = useCallback(
    async (index: number): Promise<void> => {
      const now = phaseRef.current;
      if (now.kind !== 'run') return;
      await goTo(TOURS[now.id].steps[index]?.route);
      setPhase((was) => (was.kind === 'run' && was.id === now.id ? { ...was, index } : was));
    },
    [goTo],
  );

  const end = useCallback(
    (outcome: TourOutcome): void => {
      const now = phaseRef.current;
      if (now.kind !== 'run') return;
      const after = remember(TOURS[now.id], outcome);
      const next = outcome === 'finished' ? nextToOffer(tours, after) : null;
      setPhase(next === null ? IDLE : { kind: 'offer', id: next.id });
    },
    [remember, tours],
  );

  const turnDown = useCallback((): void => {
    const now = phaseRef.current;
    if (now.kind !== 'offer') return;
    remember(TOURS[now.id], 'dismissed');
    setPhase(IDLE);
  }, [remember]);

  // once the preferences are known: offer the first tour the person has not seen, at most once a page load
  useEffect(() => {
    if (quiet || decided.current || prefs.data === undefined || phase.kind !== 'idle') return;
    decided.current = true;
    const next = nextToOffer(tours, records);
    if (next !== null) setPhase({ kind: 'offer', id: next.id });
  }, [quiet, prefs.data, phase.kind, tours, records]);

  // an admin begins viewing as someone, or the person leaves for sign-in: whatever is showing goes, unrecorded
  useEffect(() => {
    if (quiet && phase.kind !== 'idle') setPhase(IDLE);
  }, [quiet, phase.kind]);

  const start = useCallback(
    (id: TourId): void => {
      void begin(id);
    },
    [begin],
  );
  const running = phase.kind === 'run' ? phase.id : null;
  useEffect(() => {
    publishTours({ ids, running, start });
  }, [ids, running, start]);
  useEffect(() => () => retractTours(start), [start]);

  const offer = TOUR.offer[lastOffer.current];
  return (
    <>
      <Dialog
        variant="form"
        title={offer.title}
        description={offer.body}
        isOpen={phase.kind === 'offer'}
        onOpenChange={(open) => {
          if (!open) turnDown();
        }}
        actions={
          <>
            <Button variant="secondary" onPress={turnDown}>
              {TOUR.offer.later}
            </Button>
            <Button variant="primary" autoFocus onPress={() => void begin(lastOffer.current)}>
              {TOUR.offer.start}
            </Button>
          </>
        }
      />
      {phase.kind === 'run' ? (
        <Tour key={phase.id} steps={TOURS[phase.id].steps} isOpen index={phase.index} onIndexChange={(index) => void change(index)} onClose={end} />
      ) : null}
    </>
  );
}
