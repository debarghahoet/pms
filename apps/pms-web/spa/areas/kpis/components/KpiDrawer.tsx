// A KPI opened: its description, the form for what the viewer writes, and its history. The person writes their check-in (this month,
// or last while its window is open; it counts for the block its month is in, P12); their direct manager rates the period whose window is open; anyone else who may see it reads.
import { checkinBlockLabel, type PilotKpi, type PilotKpiView } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, SegmentedControl, StatusChip, TextArea, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { KPI_DRAWER, monthName, periodName, periodWord } from '../copy.ts';
import { blockState, lastMonthOf, noteOf, ratingOf, writableMonths } from '../model.ts';
import { useSaveNote, useSaveRating } from '../mutations.ts';
import { History } from './History.tsx';
import styles from './kpis.module.css';
import { LevelField } from './LevelField.tsx';
import { Block, Muted, Written } from './parts.tsx';

const FORM_ID = 'kpi-entry-form';

export interface KpiDrawerProps {
  /** The KPI to show, or undefined while none is open. */
  kpi: PilotKpi | undefined;
  view: PilotKpiView;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Opens the form that edits the KPI; given only where the viewer may edit it. */
  onEdit?: ((kpiId: string) => void) | undefined;
}

export function KpiDrawer(props: KpiDrawerProps): ReactNode {
  const { kpi } = props;
  if (kpi === undefined) return null;
  return <Opened key={kpi.id} {...props} kpi={kpi} />;
}

function Opened({ kpi, view, isOpen, onOpenChange, onEdit }: KpiDrawerProps & { kpi: PilotKpi }): ReactNode {
  const viewOnly = useViewOnly();
  const words = KPI_DRAWER;
  const writes = view.isSelf ? 'note' : view.canRate ? 'rating' : null;
  const months = writableMonths(kpi, view.window);
  const rateable = view.canRate ? kpi.ratingOpen : [];
  const [month, setMonth] = useState(view.window.current);
  const [periodId, setPeriodId] = useState(rateable.at(-1) ?? '');
  const targetPeriod = rateable.includes(periodId) ? periodId : (rateable.at(-1) ?? '');
  const open = writes === 'note' ? months.includes(month) : writes === 'rating' && targetPeriod !== '';

  const noted = noteOf(kpi, month);
  const rated = ratingOf(kpi, targetPeriod);
  const [comment, setComment] = useState('');
  const [level, setLevel] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const savedAt = writes === 'note' ? (noted?.at ?? '') : (rated?.at ?? '');
  useEffect(() => {
    if (writes === 'note') {
      setComment(noted?.comment ?? '');
      setLevel(null);
    } else {
      setComment(rated?.comment ?? '');
      setLevel(rated?.level ?? null);
    }
    setShown(false);
  }, [month, targetPeriod, savedAt, writes]);

  const saveNote = useSaveNote(() => void toast.success(words.note.saved));
  const saveRating = useSaveRating(() => void toast.success(words.rating.saved));
  const save = writes === 'note' ? saveNote : saveRating;
  const pending = save.isPending;
  const failed = writeMessage(save.error);
  const fields = invalidFields(save.error);

  const commentBad = writes === 'note' && shown && (comment.trim() === '' || comment.trim().length > 2000);
  const levelBad = writes === 'rating' && shown && level === null;
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (writes === 'note') {
      if (comment.trim() === '' || comment.trim().length > 2000) return;
      saveNote.mutate({ id: kpi.id, month, body: { comment: comment.trim() } });
      return;
    }
    if (level === null) return;
    saveRating.mutate({ id: kpi.id, periodId: targetPeriod, body: { level, comment: comment.trim() } });
  };

  const person = view.person.displayName;
  const origin = kpi.origin === 'assigned' ? words.assignedBy(kpi.createdBy.displayName) : view.isSelf ? words.own : words.ownOf(kpi.createdBy.displayName);
  const leaveOut = open && writes === 'note' ? [month] : [];
  const theirNote = noteOf(kpi, lastMonthOf(targetPeriod)) ?? noteOf(kpi, view.window.current);

  return (
    <Drawer
      title={kpi.title}
      description={`${origin} · ${words.period(kpi.period)}`}
      // rating: wide enough for the four levels in a row (the picker needs 668), as the manager's rating form asks
      size={open && writes === 'rating' ? 'lg' : 'md'}
      isOpen={isOpen}
      onOpenChange={(next) => !pending && onOpenChange(next)}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{words.close}</Button>
          {kpi.canEdit && onEdit !== undefined ? (
            <Button onPress={() => onEdit(kpi.id)} {...viewOnlyProps(viewOnly)}>
              {words.edit}
            </Button>
          ) : null}
          {open ? (
            <Button variant="primary" type="submit" form={FORM_ID} isPending={pending} pendingLabel={writes === 'note' ? words.note.saving : words.rating.saving} {...viewOnlyProps(viewOnly)}>
              {writes === 'note' ? words.note.save : words.rating.save}
            </Button>
          ) : null}
        </>
      }
    >
      <div className={styles.body}>
        {kpi.state === 'closed' ? (
          <div className={styles.meta}>
            <StatusChip>{words.closed}</StatusChip>
          </div>
        ) : null}
        <Block title={words.descriptionHeading}>{kpi.description === '' ? <Muted>{words.noDescription}</Muted> : <Written>{kpi.description}</Written>}</Block>

        {writes === 'note' && months.length > 1 ? (
          <SegmentedControl aria-label={words.monthSwitch} options={months.map((id) => ({ id, label: monthName(id) }))} value={month} onChange={setMonth} />
        ) : null}
        {writes === 'rating' && rateable.length > 1 ? (
          <SegmentedControl aria-label={words.periodSwitch} options={rateable.map((id) => ({ id, label: periodName(id) }))} value={targetPeriod} onChange={setPeriodId} />
        ) : null}

        {open && writes === 'note' ? (
          <Block title={words.note.heading(checkinBlockLabel(kpi.checkin, month))}>
            {/* one line whichever it says, so saving moves nothing */}
            <Muted>{words.note.state[blockState(kpi, month, view.today)]}</Muted>
            <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
              <TextArea label={words.note.comment} description={words.note.commentHelp} value={comment} onChange={setComment} isRequired {...(commentBad || fields.includes('comment') ? { errorMessage: words.note.missing } : {})} />
              {failed === null ? null : (
                <InlineMessage variant="error" live>
                  {failed}
                </InlineMessage>
              )}
            </form>
          </Block>
        ) : null}

        {open && writes === 'rating' ? (
          <Block title={words.rating.heading(targetPeriod)}>
            <div className={styles.entry}>
              <Muted>{words.rating.theirNote(person, theirNote?.month ?? view.window.current)}</Muted>
              {theirNote === undefined ? (
                <Muted>{words.rating.noNote}</Muted>
              ) : (
                <Written>{theirNote.comment}</Written>
              )}
            </div>
            <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
              <LevelField label={words.rating.level} value={level} onChange={setLevel} {...(levelBad || fields.includes('level') ? { errorMessage: words.rating.missingLevel } : {})} />
              <TextArea label={words.rating.comment} description={words.rating.commentHelp} value={comment} onChange={setComment} />
              {failed === null ? null : (
                <InlineMessage variant="error" live>
                  {failed}
                </InlineMessage>
              )}
            </form>
          </Block>
        ) : null}

        {writes === 'note' && kpi.state === 'closed' ? <Muted>{words.note.lockedClosed}</Muted> : null}
        {writes === 'rating' && kpi.state === 'active' && rateable.length === 0 ? <Muted>{`${periodWord(kpi.period)}. ${words.rating.notOpen}`}</Muted> : null}

        <Block title={words.history.heading}>
          <History kpi={kpi} personName={person} isSelf={view.isSelf} leaveOut={leaveOut} />
        </Block>
      </div>
    </Drawer>
  );
}
