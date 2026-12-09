// The new-goal drawer: opens on `?new=<level>` (and `&parent=<id>` for a goal aligned under another), so the address
// opens it directly and Back closes it. The level, the quarter, the department, the owner, the parent and the weight
// are chosen from what the person may do (the form context) and what the server will accept; a goal made for someone
// else is active at once, and a person's own goal is a draft until it is approved.
import { WS_OKR_ENDPOINTS, WS_OKR_LIMITS, type WsOkrContext, type WsOkrCreateBody, type WsOkrLevel } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, NumberField, Select, SelectItem, TextArea, TextField, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../shared/PersonPicker.tsx';
import { MoreOptions } from '../_kit/parts.tsx';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { GOALS } from './copy.ts';
import { FORM_ID, GOAL_READS, overLimit, useParentOptions } from './forms.tsx';
import { objectiveQuery, weightQuery } from './queries.ts';
import styles from './goals.module.css';

type Option = { readonly id: string; readonly name: string };

export interface CreateDrawerProps {
  /** The level in the URL, or undefined while the drawer is closed. */
  level: WsOkrLevel | undefined;
  /** The goal to align under, from the URL. */
  parentId: string | undefined;
  /** The quarter the list shows: the form starts there. */
  period: string;
  context: WsOkrContext | null;
  onOpenChange: (isOpen: boolean) => void;
}

/** The levels this person may create, from the form context; before it is read, only their own. */
function allowedLevels(context: WsOkrContext | null): WsOkrLevel[] {
  const levels: WsOkrLevel[] = ['individual'];
  if (context?.can.department === true) levels.push('department');
  if (context?.can.company === true) levels.push('company');
  return levels;
}

export function CreateDrawer({ level, parentId, period, context, onOpenChange }: CreateDrawerProps): ReactNode {
  const [pending, setPending] = useState(false);
  const viewOnly = useViewOnly();
  const onPending = useCallback((next: boolean) => setPending(next), []);
  return (
    <Drawer
      title={GOALS.form.createTitle}
      size="lg"
      isOpen={level !== undefined}
      onOpenChange={onOpenChange}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{GOALS.cancel}</Button>
          <Button variant="primary" type="submit" form={FORM_ID} isPending={pending} pendingLabel={GOALS.form.creating} {...viewOnlyProps(viewOnly)}>
            {GOALS.form.create}
          </Button>
        </>
      }
    >
      {level === undefined ? null : <CreateForm key={`${level}:${parentId ?? ''}`} initialLevel={level} parentId={parentId} period={period} context={context} onClose={() => onOpenChange(false)} onPending={onPending} />}
    </Drawer>
  );
}

interface FormProps {
  initialLevel: WsOkrLevel;
  parentId: string | undefined;
  period: string;
  context: WsOkrContext | null;
  onClose: () => void;
  onPending: (pending: boolean) => void;
}

function CreateForm({ initialLevel, parentId, period: listPeriod, context, onClose, onPending }: FormProps): ReactNode {
  const { api, session } = useWorkspace();
  const levels = allowedLevels(context);
  const parentRead = useQuery({ ...objectiveQuery(api, parentId ?? ''), enabled: parentId !== undefined });
  const parent = parentRead.data?.objective ?? null;

  const [level, setLevel] = useState<WsOkrLevel>(levels.includes(initialLevel) ? initialLevel : 'individual');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [chosenPeriod, setPeriod] = useState(listPeriod);
  const [unitId, setUnitId] = useState(context?.departments[0]?.id ?? '');
  const [owner, setOwner] = useState<PickedPerson | null>({ id: session.person.id, displayName: session.person.displayName });
  const [chosenParent, setParent] = useState(parentId ?? 'none');
  const [weight, setWeight] = useState<number | null>(0);
  const [shown, setShown] = useState(false);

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
  const weights = useQuery({ ...weightQuery(api, ownerId, period, undefined), enabled: level === 'individual' });
  const left = level === 'individual' ? (weights.data?.remaining ?? null) : null;
  const { options: parentOptions, loading: parentLoading } = useParentOptions(period, level, undefined, parent === null ? null : { id: parent.id, title: parent.title, level: parent.level });

  const save = useWrite(
    (apiClient, body: WsOkrCreateBody, idempotencyKey) => apiClient.request(WS_OKR_ENDPOINTS['API-201'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        if (level === 'individual' && !forSomeone) toast.success(GOALS.form.createdDraft, { description: GOALS.form.createdDraftBody });
        else toast.success(GOALS.form.created, { description: GOALS.form.createdLive });
        onClose();
      },
    },
  );
  useEffect(() => {
    onPending(save.isPending);
    return () => onPending(false);
  }, [save.isPending, onPending]);
  const refused = invalidFields(save.error);

  const errors = {
    title: (shown && title.trim() === '' ? GOALS.form.errors.title : undefined) ?? overLimit(title.trim(), WS_OKR_LIMITS.title),
    description: overLimit(description, WS_OKR_LIMITS.description),
    department: (shown && level === 'department' && unitId === '') || refused.includes('orgUnitId') ? GOALS.form.errors.department : undefined,
    owner: (shown && level === 'individual' && owner === null) || refused.includes('ownerPersonId') ? GOALS.form.errors.owner : undefined,
    weight: level === 'individual' && ((left !== null && (weight ?? 0) > left) || refused.includes('weight')) ? GOALS.form.errors.weight : undefined,
    parent: refused.includes('parentObjectiveId') ? GOALS.form.errors.parent : undefined,
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (title.trim() === '' || errors.title !== undefined || errors.description !== undefined || (level === 'department' && unitId === '') || (level === 'individual' && owner === null) || errors.weight !== undefined) return;
    const body: WsOkrCreateBody = {
      level,
      periodKey: period,
      title: title.trim(),
      ...(description.trim() === '' ? {} : { description }),
      ...(level === 'department' ? { orgUnitId: unitId } : {}),
      ...(level === 'individual' && forSomeone ? { ownerPersonId: ownerId } : {}),
      ...(chosenParent === 'none' || level === 'company' ? {} : { parentObjectiveId: chosenParent }),
      ...(level === 'individual' && (weight ?? 0) > 0 ? { weight: weight ?? 0 } : {}),
    };
    save.mutate(body);
  };

  const levelOptions: Option[] = levels.map((id) => ({ id, name: GOALS.levels[id] }));
  const periodOptions: Option[] = (context?.periods.map((p) => p.key) ?? [period]).map((key) => ({ id: key, name: `${GOALS.period(key)} (${GOALS.periodMonths(key)})` }));
  const note = level === 'individual' ? (forSomeone ? GOALS.form.levelNote.individualFor : GOALS.form.levelNote.individual) : GOALS.form.levelNote[level];
  const message = writeMessage(save.error);
  // an optional field with something to say opens the disclosure, so the message is never out of sight
  const more = errors.description !== undefined || errors.weight !== undefined || errors.parent !== undefined;

  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      {levels.length > 1 ? (
        <Select<Option> label={GOALS.form.level} description={note} items={levelOptions} value={level} onChange={(key) => key !== null && setLevel(key === 'department' || key === 'company' ? key : 'individual')}>
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      ) : (
        <p className={styles.muted}>{note}</p>
      )}
      <TextField label={GOALS.form.titleField} description={GOALS.form.titleHelp} value={title} onChange={setTitle} isRequired autoFocus {...(errors.title === undefined ? {} : { errorMessage: errors.title })} />
      {level === 'department' ? (
        <Select<{ id: string; name: string }>
          label={GOALS.form.department}
          items={context?.departments ?? []}
          value={unitId === '' ? null : unitId}
          onChange={(key) => key !== null && setUnitId(String(key))}
          {...(errors.department === undefined ? {} : { errorMessage: errors.department })}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      ) : null}
      {level === 'individual' && context?.can.assign === true ? (
        <PersonPicker label={GOALS.form.owner} description={GOALS.form.ownerHelp} value={owner} onChange={setOwner} isRequired {...(errors.owner === undefined ? {} : { errorMessage: errors.owner })} />
      ) : null}
      <MoreOptions label={GOALS.form.more} forceOpen={more}>
        <TextArea
          label={GOALS.form.description}
          description={GOALS.form.descriptionHelp}
          value={description}
          onChange={setDescription}
          {...(errors.description === undefined ? {} : { errorMessage: errors.description })}
        />
        <div className={styles.pair}>
          <Select<Option>
            label={GOALS.form.period}
            items={periodOptions}
            value={period}
            onChange={(key) => parent === null && key !== null && setPeriod(String(key))}
            {...(parent === null ? {} : { description: GOALS.form.periodFollows })}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
        </div>
        {level === 'company' ? null : (
          <Select<Option>
            label={GOALS.form.parent}
            description={parentLoading ? GOALS.form.parentLoading : GOALS.form.parentHelp}
            items={parentOptions}
            value={chosenParent}
            onChange={(key) => key !== null && setParent(String(key))}
            {...(errors.parent === undefined ? {} : { errorMessage: errors.parent })}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
        )}
        {level === 'individual' ? (
          <NumberField label={GOALS.form.weight} description={GOALS.form.weightHelp(left)} unit="%" min={0} max={100} value={weight} onChange={setWeight} {...(errors.weight === undefined ? {} : { errorMessage: errors.weight })} />
        ) : null}
      </MoreOptions>
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
    </form>
  );
}
