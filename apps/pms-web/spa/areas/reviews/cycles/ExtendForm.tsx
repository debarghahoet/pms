// The form in a cycle's drawer that gives chosen people more time for one stage. The new date must be later than the
// cycle's and than each chosen person's own, as the server checks; nothing is sent when it is not.
import { WS_REVIEW_LIMITS, type WsReviewCycleDetail } from '@pms/contracts/api';
import { Button, Checkbox, CheckboxGroup, DateInput, Radio, RadioGroup, ScrollArea } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { formatDate } from '../../../format.ts';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { DrawerSection, fieldError, requiredHelp, WriteError } from '../components/fields.tsx';
import { ButtonRow, Stack } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { useExtendDue } from '../mutations.ts';
import styles from './cycles.module.css';

const X = REVIEWS.cycles.extend;

export interface ExtendFormProps {
  detail: WsReviewCycleDetail;
  today: string;
  viewOnly: boolean;
}

export function ExtendForm({ detail, today, viewOnly }: ExtendFormProps): ReactNode {
  const { state } = detail.cycle;
  const kinds = state === 'manager_review' ? (['manager'] as const) : state === 'draft' || state === 'self_review' ? (['self', 'manager'] as const) : ([] as const);
  const [kind, setKind] = useState<'self' | 'manager'>(kinds[0] ?? 'manager');
  const [chosen, setChosen] = useState<string[]>([]);
  const [dueOn, setDueOn] = useState('');
  const [shown, setShown] = useState<{ people?: string; date?: string }>({});
  const extend = useExtendDue(detail.cycle.id, () => {
    setChosen([]);
    setDueOn('');
  });
  if (kinds.length === 0) return null;

  const dueOf = (person: { selfDueOn: string | null; managerDueOn: string | null }): string | null => (kind === 'self' ? person.selfDueOn : person.managerDueOn);
  const people = detail.people.filter((person) => (kind === 'self' ? !person.selfSubmitted : !person.managerSubmitted));
  // the date must be later than the cycle's and than each chosen person's own, as the server checks
  const latestChosen = people
    .filter((person) => chosen.includes(person.id))
    .map(dueOf)
    .reduce<string | null>((latest, due) => (due !== null && (latest === null || due > latest) ? due : latest), dueOf(detail.cycle));
  const submit = (): void => {
    const found = {
      ...(chosen.length === 0 ? { people: X.choose } : chosen.length > WS_REVIEW_LIMITS.extend ? { people: X.tooMany } : {}),
      ...(dueOn === '' || dueOn < today || (latestChosen !== null && dueOn <= latestChosen) ? { date: X.dateRequired } : {}),
    };
    setShown(found);
    if (Object.keys(found).length === 0) extend.mutate({ kind, reviewIds: chosen, dueOn });
  };
  const message = invalidFields(extend.error).includes('dueOn') ? X.dateRequired : writeMessage(extend.error);

  return (
    <DrawerSection title={X.title} note={X.note}>
      {kinds.length > 1 ? (
        <RadioGroup
          label={X.kind}
          value={kind}
          onChange={(value) => {
            setKind(value === 'self' ? 'self' : 'manager');
            setChosen([]);
          }}
          layout="inline"
        >
          <Radio value="self">{X.self}</Radio>
          <Radio value="manager">{X.manager}</Radio>
        </RadioGroup>
      ) : null}
      <CheckboxGroup label={X.people} description={requiredHelp()} value={chosen} onChange={setChosen} isRequired {...fieldError(shown.people)}>
        <div className={styles.checks}>
          <ScrollArea aria-label={X.people}>
            <div className={styles.checkList}>
              {people.map((person) => {
                const due = dueOf(person);
                return <Checkbox key={person.id} value={person.id} label={X.person(person.subject.displayName, due === null ? REVIEWS.noDue : formatDate(due, { today }), kind === 'self' ? person.selfExtended : person.managerExtended)} />;
              })}
            </div>
          </ScrollArea>
        </div>
      </CheckboxGroup>
      <DateInput label={X.date} description={requiredHelp()} value={dueOn} onChange={setDueOn} isRequired {...fieldError(shown.date)} />
      <Stack>
        <ButtonRow>
          <Button isPending={extend.isPending} pendingLabel={X.working} onPress={submit} {...viewOnlyProps(viewOnly)}>
            {X.submit}
          </Button>
        </ButtonRow>
        <WriteError message={message} />
      </Stack>
    </DrawerSection>
  );
}
