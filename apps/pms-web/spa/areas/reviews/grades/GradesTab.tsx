// The grade scale (admins): the default scale new cycles copy, as a compact table, best first: each grade's name, what it
// means, its performance band and its expected share. A row opens the grade's drawer (`?grade=`), where it is edited, moved
// and removed; "Add a grade" opens a new one. The header's one primary action saves the scale. A cycle that has been made keeps
// the scale it was made with.
import type { WsGrade } from '@pms/contracts/api';
import { announce, Button, DataTable, InlineMessage } from '@pms/ui';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { PageError, Section } from '../../../shared/layout.tsx';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { writeMessage } from '../../../shared/write.ts';
import { ButtonRow, Muted, Stack } from '../components/layout.tsx';
import { ReviewsFrame } from '../components/ReviewsFrame.tsx';
import { WriteError } from '../components/fields.tsx';
import { REVIEWS } from '../copy.ts';
import { keyFor, reviewsHref } from '../model.ts';
import { useSaveGrades } from '../mutations.ts';
import { GRADE_COLUMNS } from '../columns.ts';
import { useReviewsTab } from '../useReviewsTab.ts';
import { GradeDrawer, type GradeFocus } from './GradeDrawer.tsx';
import styles from './grades.module.css';
import { blankDraft, checkGrades, draftOf, type GradeDraft, type GradeErrors, GRADES_MAX, GRADES_MIN, hasErrors } from './gradeDrafts.ts';

const G = REVIEWS.grades;

export function GradesTab(): ReactNode {
  const { loaded, tabs, search } = useReviewsTab('grades');
  const overlay = useSearchOverlay('grade');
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
    overlay.close();
    announce(G.removed(nameOf(gone, index)));
  };
  const add = (): void => {
    serial.current += 1;
    const draft = blankDraft(serial.current);
    setDrafts([...drafts, draft]);
    setFocus({ id: draft.id, part: 'label' });
    overlay.open(draft.id);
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

  const editingIndex = drafts.findIndex((draft) => draft.id === overlay.value);
  const editing = editingIndex < 0 ? undefined : drafts[editingIndex];
  const cells: Record<string, (draft: GradeDraft) => ReactNode> = {
    grade: (draft) => {
      const name = nameOf(draft, drafts.indexOf(draft));
      return shown?.labels.get(draft.id) === undefined && shown?.descriptions.get(draft.id) === undefined ? name : <span className={styles.refusal}>{`${name}. ${G.needsAttention}`}</span>;
    },
    meaning: (draft) => draft.description,
    band: (draft) => REVIEWS.band[draft.band],
    share: (draft) => (draft.share === null ? G.noShare : `${draft.share}%`),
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
      {/* ADOPT: Card info (the note below is a definition, which the kit's info tooltip holds) */}
      <Section title={G.heading} note={`${G.note} ${G.best}.`} tour="reviews.list">
        <Stack>
          <DataTable<GradeDraft>
            caption={G.caption}
            density="compact"
            rows={drafts}
            rowKey={(draft) => draft.id}
            rowHref={(draft) => reviewsHref(search, { tab: 'grades', grade: draft.id })}
            columns={GRADE_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }))}
          />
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
      <GradeDrawer
        draft={editing}
        index={editingIndex}
        total={drafts.length}
        canRemove={drafts.length > GRADES_MIN}
        errors={{ label: editing === undefined ? undefined : shown?.labels.get(editing.id), description: editing === undefined ? undefined : shown?.descriptions.get(editing.id) }}
        focus={focus !== null && focus.id === editing?.id ? focus.part : null}
        onFocused={clearFocus}
        onChange={(patch) => editing !== undefined && change(editing.id, patch)}
        onMove={(by) => move(editingIndex, by)}
        onRemove={() => remove(editingIndex)}
        onOpenChange={overlay.onOpenChange}
      />
    </ReviewsFrame>
  );
}
