// The new-goal form. The level, the quarter, the department, the owner, the parent and the weight are chosen from what the
// person may do (the form context) and what the server will accept; a goal made for someone else is active at once, and a
// person's own goal is a draft until it is approved. The optional fields wait behind "More options".
import { type WsOkrContext, type WsOkrLevel } from '@pms/contracts/api';
import { NumberField, TextArea, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { invalidFields, useWrite } from '../../../shared/write.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { MoreOptions } from '../../_kit/parts.tsx';
import { Choice } from '../components/Choice.tsx';
import { Muted } from '../components/text.tsx';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { asLevel, levelOptions, periodKeys, periodOptions } from '../options.ts';
import { createGoal, GOAL_READS, useObjective, useParentOptions, useWeight } from '../queries.ts';
import { allowedLevels, canSend, createBody, createErrors } from './createModel.ts';
import { FORM_ID, usePending } from './shared.ts';
import styles from './forms.module.css';

export interface CreateFormProps {
  initialLevel: WsOkrLevel;
  parentId: string | undefined;
  /** The quarter the list shows: the form starts there. */
  period: string;
  context: WsOkrContext | null;
  onClose: () => void;
  onPending: (pending: boolean) => void;
}

export function CreateForm({ initialLevel, parentId, period: listPeriod, context, onClose, onPending }: CreateFormProps): ReactNode {
  const { session } = useWorkspace();
  const levels = allowedLevels(context);
  const parent = useObjective(parentId).data?.objective ?? null;

  const [level, setLevel] = useState<WsOkrLevel>(levels.includes(initialLevel) ? initialLevel : 'individual');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [chosenPeriod, setPeriod] = useState(listPeriod);
  const [unitId, setUnitId] = useState(context?.departments[0]?.id ?? '');
  const [owner, setOwner] = useState<PickedPerson | null>({ id: session.person.id, displayName: session.person.displayName });
  const [chosenParent, setParent] = useState(parentId ?? 'none');
  const [weight, setWeight] = useState<number | null>(0);
  const [tried, setTried] = useState(false);

  // a goal aligned under another is in that goal's quarter, and starts at the level below it
  const period = parent?.periodKey ?? chosenPeriod;
  useEffect(() => {
    if (parent === null) return;
    setParent(parent.id);
    setLevel((current) => {
      const below = parent.level === 'company' ? (levels.includes('department') ? 'department' : 'individual') : 'individual';
      return current === 'company' || (current === 'department' && parent.level === 'department') ? below : current;
    });
  }, [parent?.id]);
  useEffect(() => {
    if (unitId === '' && context !== null && context.departments[0] !== undefined) setUnitId(context.departments[0].id);
  }, [context, unitId]);

  const ownerId = level === 'individual' ? (owner?.id ?? session.person.id) : session.person.id;
  const forSomeone = level === 'individual' && ownerId !== session.person.id;
  const left = useWeight(ownerId, period, level === 'individual').data?.remaining ?? null;
  const { options: parentOptions, loading: parentLoading } = useParentOptions(period, level, undefined, parent === null ? null : { id: parent.id, title: parent.title, level: parent.level });

  const save = useWrite(createGoal, {
    invalidates: GOAL_READS,
    onDone: () => {
      if (level === 'individual' && !forSomeone) toast.success(GOALS.form.createdDraft, { description: GOALS.form.createdDraftBody });
      else toast.success(GOALS.form.created, { description: GOALS.form.createdLive });
      onClose();
    },
  });
  usePending(save.isPending, onPending);

  const values = { level, title, description, period, unitId, owner, parent: chosenParent, weight };
  const errors = createErrors(values, { tried, left: level === 'individual' ? left : null, refused: invalidFields(save.error) });
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setTried(true);
    if (canSend(values, errors)) save.mutate(createBody(values, ownerId, forSomeone));
  };

  const note = level === 'individual' ? (forSomeone ? GOALS.form.levelNote.individualFor : GOALS.form.levelNote.individual) : GOALS.form.levelNote[level];
  // an optional field with something to say opens the disclosure, so the message is never out of sight
  const more = errors.description !== undefined || errors.weight !== undefined || errors.parent !== undefined;

  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      {levels.length > 1 ? <Choice label={GOALS.form.level} description={note} options={levelOptions(levels)} value={level} onChange={(id) => setLevel(asLevel(id))} /> : <Muted as="p">{note}</Muted>}
      <TextField label={GOALS.form.titleField} description={GOALS.form.titleHelp} value={title} onChange={setTitle} isRequired autoFocus {...(errors.title === undefined ? {} : { errorMessage: errors.title })} />
      {level === 'department' ? <Choice label={GOALS.form.department} options={context?.departments ?? []} value={unitId === '' ? null : unitId} onChange={setUnitId} errorMessage={errors.department} /> : null}
      {level === 'individual' && context?.can.assign === true ? (
        <PersonPicker label={GOALS.form.owner} description={GOALS.form.ownerHelp} value={owner} onChange={setOwner} isRequired {...(errors.owner === undefined ? {} : { errorMessage: errors.owner })} />
      ) : null}
      <MoreOptions label={GOALS.form.more} forceOpen={more}>
        <TextArea label={GOALS.form.description} description={GOALS.form.descriptionHelp} value={description} onChange={setDescription} {...(errors.description === undefined ? {} : { errorMessage: errors.description })} />
        {/* the quarter keeps the width of one of two columns, as the other short fields do */}
        <div className={styles.pair}>
          <Choice
            label={GOALS.form.period}
            options={periodOptions(periodKeys(context, period), period)}
            value={period}
            onChange={(id) => parent === null && setPeriod(id)}
            description={parent === null ? undefined : GOALS.form.periodFollows}
          />
        </div>
        {level === 'company' ? null : (
          <Choice label={GOALS.form.parent} description={parentLoading ? GOALS.form.parentLoading : GOALS.form.parentHelp} options={parentOptions} value={chosenParent} onChange={setParent} errorMessage={errors.parent} />
        )}
        {level === 'individual' ? (
          <NumberField label={GOALS.form.weight} description={GOALS.form.weightHelp(left)} unit={GOALS.units.percent} min={0} max={100} value={weight} onChange={setWeight} {...(errors.weight === undefined ? {} : { errorMessage: errors.weight })} />
        ) : null}
      </MoreOptions>
      <Refusal error={save.error} />
    </form>
  );
}
