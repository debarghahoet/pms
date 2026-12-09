// The grade scale (admins): the default scale new cycles copy. Each grade has a name, what it means, its performance band
// and an optional expected share. The scale is best first; the header's one primary action saves it. A cycle that has been
// made keeps the scale it was made with.
import { WS_REVIEWS_ENDPOINTS, type WsGrade, type WsReviewBand, type WsReviewSettings } from '@pms/contracts/api';
import { Button, Card, InlineMessage, NumberField, Select, SelectItem, TextArea, TextField, toast } from '@pms/ui';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { CardGrid, PageError, Section } from '../../shared/layout.tsx';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';
import { REVIEWS } from './copy.ts';
import { keyFor, type ReviewsTab } from './model.ts';
import { ReviewsFrame } from './parts.tsx';
import styles from './reviews.module.css';

const G = REVIEWS.grades;
const BANDS: readonly { id: WsReviewBand; name: string }[] = [
  { id: 'high', name: REVIEWS.band.high },
  { id: 'medium', name: REVIEWS.band.medium },
  { id: 'low', name: REVIEWS.band.low },
];

/** A grade as it is edited: its key is null until it has been saved once. */
interface Draft {
  readonly id: string;
  readonly key: string | null;
  readonly label: string;
  readonly description: string;
  readonly band: WsReviewBand;
  readonly share: number | null;
}

/** The contract's limits on a grade (`WsGrade`): its name and what it means. */
const LABEL_MAX = 60;
const DESCRIPTION_MAX = 300;

let counter = 0;
const draftOf = (grade: WsGrade): Draft => ({ id: grade.key, key: grade.key, label: grade.label, description: grade.description, band: grade.band, share: grade.expectedShare });
const blank = (): Draft => ({ id: `new-${(counter += 1)}`, key: null, label: '', description: '', band: 'medium', share: null });

export interface GradesTabProps {
  data: WsReviewSettings;
  outOfDate: boolean;
  tabs: readonly ReviewsTab[];
}

interface Errors {
  readonly labels: ReadonlyMap<string, string>;
  readonly descriptions: ReadonlyMap<string, string>;
  readonly shares: string | null;
  readonly count: string | null;
}

function check(drafts: readonly Draft[]): Errors {
  const labels = new Map<string, string>();
  const descriptions = new Map<string, string>();
  const seen = new Set<string>();
  for (const draft of drafts) {
    const label = draft.label.trim();
    if (label === '') labels.set(draft.id, G.errors.label);
    else if ([...label].length > LABEL_MAX) labels.set(draft.id, G.errors.labelLong);
    else if (seen.has(label.toLowerCase())) labels.set(draft.id, G.errors.labelTwice);
    seen.add(label.toLowerCase());
    if ([...draft.description.trim()].length > DESCRIPTION_MAX) descriptions.set(draft.id, G.errors.descriptionLong);
  }
  const shares = drafts.map((draft) => draft.share);
  const some = shares.some((share) => share !== null);
  const total = shares.reduce<number>((sum, share) => sum + (share ?? 0), 0);
  return {
    labels,
    descriptions,
    shares: some && (shares.some((share) => share === null) || total !== 100) ? G.errors.shares : null,
    count: drafts.length < 2 || drafts.length > 10 ? G.errors.count : null,
  };
}

export function GradesTab({ data, outOfDate, tabs }: GradesTabProps): ReactNode {
  const viewOnly = useViewOnly();
  const [drafts, setDrafts] = useState<readonly Draft[]>(() => data.gradeScale.map(draftOf));
  const [shown, setShown] = useState<Errors | null>(null);

  const save = useWrite(
    (client, body: WsReviewSettings, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-293'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews']],
      onDone: (saved) => {
        setDrafts(saved.gradeScale.map(draftOf));
        toast.success(G.saved, { description: G.savedNext });
      },
    },
  );

  const change = (id: string, patch: Partial<Draft>): void => {
    setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
    setShown(null);
  };
  const move = (index: number, by: -1 | 1): void =>
    setDrafts((current) => {
      const next = [...current];
      const other = next[index + by];
      const here = next[index];
      if (other === undefined || here === undefined) return current;
      next[index] = other;
      next[index + by] = here;
      return next;
    });

  const submit = (): void => {
    const found = check(drafts);
    setShown(found);
    if (found.labels.size > 0 || found.descriptions.size > 0 || found.shares !== null || found.count !== null) return;
    const taken = new Set(drafts.flatMap((draft) => (draft.key === null ? [] : [draft.key])));
    const gradeScale = drafts.map((draft): WsGrade => {
      const key = draft.key ?? keyFor(draft.label, taken);
      taken.add(key);
      return { key, label: draft.label.trim(), description: draft.description.trim(), band: draft.band, expectedShare: draft.share };
    });
    save.mutate({ gradeScale });
  };

  const sum = drafts.reduce<number>((total, draft) => total + (draft.share ?? 0), 0);
  const anyShare = drafts.some((draft) => draft.share !== null);
  const message = writeMessage(save.error);
  const action = (
    <Button variant="primary" data-tour="reviews.primary" isPending={save.isPending} pendingLabel={G.saving} onPress={submit} {...viewOnlyProps(viewOnly)}>
      {G.save}
    </Button>
  );

  return (
    <ReviewsFrame tabs={tabs} current="grades" actions={action}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <Section title={G.heading} note={`${G.note} ${G.best}.`} tour="reviews.list">
        <div className={styles.stack}>
          <CardGrid columns={2} as="list">
            {drafts.map((draft, index) => (
              <li key={draft.id} className="motion-rise" style={{ '--index': Math.min(index, 5) } as CSSProperties}>
                <Card headingLevel={3} heading={draft.label.trim() === '' ? G.gradeN(index + 1) : draft.label}>
                  <div className={styles.gradeFields}>
                    <div className={styles.span}>
                      <TextField label={G.fields.label} value={draft.label} onChange={(label) => change(draft.id, { label })} isRequired {...(shown?.labels.get(draft.id) ? { errorMessage: shown.labels.get(draft.id) ?? '' } : {})} />
                    </div>
                    <div className={styles.span}>
                      <TextArea
                        label={G.fields.description}
                        value={draft.description}
                        onChange={(description) => change(draft.id, { description })}
                        {...(shown?.descriptions.get(draft.id) ? { errorMessage: shown.descriptions.get(draft.id) ?? '' } : {})}
                      />
                    </div>
                    <Select<{ id: WsReviewBand; name: string }>
                      label={G.fields.band}
                      description={G.bandHelp}
                      items={BANDS}
                      value={draft.band}
                      onChange={(key) => change(draft.id, { band: key === 'high' || key === 'low' ? key : 'medium' })}
                    >
                      {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
                    </Select>
                    <NumberField label={G.fields.share} unit="%" min={0} max={100} value={draft.share} onChange={(share) => change(draft.id, { share })} />
                    <div className={`${styles.buttons} ${styles.span}`}>
                      {index === 0 ? null : (
                        <Button size="sm" onPress={() => move(index, -1)}>
                          {G.up}
                        </Button>
                      )}
                      {index === drafts.length - 1 ? null : (
                        <Button size="sm" onPress={() => move(index, 1)}>
                          {G.down}
                        </Button>
                      )}
                      {drafts.length <= 2 ? null : (
                        <Button size="sm" variant="quiet" onPress={() => setDrafts((current) => current.filter((d) => d.id !== draft.id))}>
                          {G.remove}
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </CardGrid>
          <div className={styles.buttons}>
            {drafts.length >= 10 ? null : <Button onPress={() => setDrafts((current) => [...current, blank()])}>{G.add}</Button>}
            <span className={styles.note} aria-live="polite">
              {anyShare ? G.total(sum) : G.totalNone}
            </span>
          </div>
          <InlineMessage variant="info">{G.shareHelp}</InlineMessage>
          {shown?.shares ? (
            <InlineMessage variant="error" live>
              {shown.shares}
            </InlineMessage>
          ) : null}
          {shown?.count ? (
            <InlineMessage variant="error" live>
              {shown.count}
            </InlineMessage>
          ) : null}
          {message ? (
            <InlineMessage variant="error" live>
              {message}
            </InlineMessage>
          ) : null}
        </div>
      </Section>
    </ReviewsFrame>
  );
}
