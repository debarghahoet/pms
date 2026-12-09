// The grade scale (admins): the default scale new cycles copy. Each grade has a name, what it means, its performance band
// and an optional expected share. The scale is best first; the header's one primary action saves it. A cycle that has been
// made keeps the scale it was made with.
import type { WsGrade } from '@pms/contracts/api';
import { announce, Button, InlineMessage } from '@pms/ui';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { CardGrid, PageError, Section } from '../../../shared/layout.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { writeMessage } from '../../../shared/write.ts';
import { ButtonRow, Muted, Stack, STAGGER } from '../components/layout.tsx';
import { ReviewsFrame } from '../components/ReviewsFrame.tsx';
import { WriteError } from '../components/fields.tsx';
import { REVIEWS } from '../copy.ts';
import { keyFor } from '../model.ts';
import { useSaveGrades } from '../mutations.ts';
import { useReviewsTab } from '../useReviewsTab.ts';
import { GradeCard, type GradeFocus } from './GradeCard.tsx';
import { blankDraft, checkGrades, draftOf, type GradeDraft, type GradeErrors, GRADES_MAX, GRADES_MIN, hasErrors } from './gradeDrafts.ts';

const G = REVIEWS.grades;

export function GradesTab(): ReactNode {
  const { loaded, tabs } = useReviewsTab('grades');
  const viewOnly = useViewOnly();
  const [drafts, setDrafts] = useState<readonly GradeDraft[]>(() => loaded.data.gradeScale.map(draftOf));
  const [shown, setShown] = useState<GradeErrors | null>(null);
  const [focus, setFocus] = useState<{ id: string; part: GradeFocus } | null>(null);
  const serial = useRef(0);
  const save = useSaveGrades((saved) => {
    setDrafts(saved.map(draftOf));
    setShown(null);
  });
  const clearFocus = useCallback(() => setFocus(null), []);

  const change = (id: string, patch: Partial<GradeDraft>): void => {
    setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
    setShown(null);
  };
  const nameOf = (draft: GradeDraft, index: number): string => (draft.label.trim() === '' ? G.gradeN(index + 1) : draft.label.trim());

  const move = (index: number, by: -1 | 1): void => {
    const here = drafts[index];
    const other = drafts[index + by];
    if (here === undefined || other === undefined) return;
    const next = [...drafts];
    next[index] = other;
    next[index + by] = here;
    setDrafts(next);
    const place = index + by;
    // the button that was pressed goes when the grade reaches the end it was heading for: focus its opposite
    const atEnd = by === -1 ? place === 0 : place === drafts.length - 1;
    setFocus({ id: here.id, part: (by === -1) !== atEnd ? 'up' : 'down' });
    announce(G.moved(nameOf(here, index), place + 1, drafts.length));
  };
  const remove = (index: number): void => {
    const gone = drafts[index];
    if (gone === undefined) return;
    const next = drafts.filter((_, at) => at !== index);
    setDrafts(next);
    const neighbour = next[index] ?? next[index - 1];
    if (neighbour !== undefined) setFocus({ id: neighbour.id, part: 'label' });
    announce(G.removed(nameOf(gone, index)));
  };
  const add = (): void => {
    serial.current += 1;
    const draft = blankDraft(serial.current);
    setDrafts([...drafts, draft]);
    setFocus({ id: draft.id, part: 'label' });
    announce(G.added(drafts.length + 1));
  };

  const submit = (): void => {
    const found = checkGrades(drafts);
    setShown(found);
    if (hasErrors(found)) return;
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
  const action = (
    <Button variant="primary" data-tour="reviews.primary" isPending={save.isPending} pendingLabel={G.saving} onPress={submit} {...viewOnlyProps(viewOnly)}>
      {G.save}
    </Button>
  );

  return (
    <ReviewsFrame tabs={tabs} current="grades" actions={action}>
      {loaded.outOfDate ? <PageError variant="warning" /> : null}
      <Section title={G.heading} note={`${G.note} ${G.best}.`} tour="reviews.list">
        <Stack>
          <CardGrid columns={2} as="list" className={STAGGER}>
            {drafts.map((draft, index) => (
              <li key={draft.id} className="motion-rise">
                <GradeCard
                  draft={draft}
                  index={index}
                  total={drafts.length}
                  canRemove={drafts.length > GRADES_MIN}
                  errors={{ label: shown?.labels.get(draft.id), description: shown?.descriptions.get(draft.id) }}
                  focus={focus?.id === draft.id ? focus.part : null}
                  onFocused={clearFocus}
                  onChange={(patch) => change(draft.id, patch)}
                  onMove={(by) => move(index, by)}
                  onRemove={() => remove(index)}
                />
              </li>
            ))}
          </CardGrid>
          <ButtonRow>
            {drafts.length >= GRADES_MAX ? null : <Button onPress={add}>{G.add}</Button>}
            <Muted aria-live="polite">{anyShare ? G.total(sum) : G.totalNone}</Muted>
          </ButtonRow>
          <InlineMessage variant="info">{G.shareHelp}</InlineMessage>
          <WriteError message={shown?.shares} />
          <WriteError message={shown?.count} />
          <WriteError message={writeMessage(save.error)} />
        </Stack>
      </Section>
    </ReviewsFrame>
  );
}
