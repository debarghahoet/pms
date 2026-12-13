// The new-cycle drawer, opened by `?new=1`: a name, the period, the two due dates and who is in it. Everything but the name
// starts filled in (the half-year today is in, due in two and four weeks, everyone active). Its checks run when the person
// presses Create and say what is wrong beside the field; a refusal from the API names its fields the same way.
import type { WsReviewCycleBody } from '@pms/contracts/api';
import { Button, Checkbox, CheckboxGroup, DateInput, Drawer, InlineMessage, Radio, RadioGroup, TextField } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { formatDate, istToday } from '../../../format.ts';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { MoreOptions } from '../../_kit/parts.tsx';
import { fieldError, requiredHelp, WriteError } from '../components/fields.tsx';
import { Hint, Stack } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { cycleDefaults } from '../model.ts';
import { useCreateCycle } from '../mutations.ts';
import { useCycleOptions } from '../queries.ts';
import styles from './cycles.module.css';
import { checkNewCycle, type NewCycleErrors, refusedNewCycle } from './newCycleChecks.ts';

const N = REVIEWS.cycles.new;

export function NewCycleDrawer(): ReactNode {
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('new');
  const [values, setValues] = useState<WsReviewCycleBody>(() => ({ ...cycleDefaults(istToday()), scope: 'everyone', departmentIds: [] }));
  const [shown, setShown] = useState<NewCycleErrors>({});
  const options = useCycleOptions();
  const departments = options.data?.departments ?? [];
  const create = useCreateCycle(overlay.close);

  const set = <K extends keyof WsReviewCycleBody>(key: K, value: WsReviewCycleBody[K]): void => {
    setValues((current) => ({ ...current, [key]: value }));
    setShown((current) => ({ ...current, [key]: undefined }));
  };
  const submit = (): void => {
    const body: WsReviewCycleBody = { ...values, name: values.name.trim(), departmentIds: values.scope === 'departments' ? values.departmentIds : [] };
    const found = checkNewCycle(body);
    setShown(found);
    if (Object.keys(found).length === 0) create.mutate(body);
  };

  // how many people the choice holds, to tell "nobody matches" from "more than a cycle holds"
  const peopleInScope = values.scope === 'everyone' ? (options.data?.everyone ?? 0) : departments.filter((d) => values.departmentIds.includes(d.id)).reduce((sum, d) => sum + d.people, 0);
  const refused = invalidFields(create.error);
  const server = refusedNewCycle(refused, peopleInScope);
  const dateErrors = [shown.periodFrom, shown.periodTo, server.periodTo, shown.selfDueOn, shown.managerDueOn, server.managerDueOn];

  return (
    <Drawer
      title={N.title}
      description={N.description}
      size="lg"
      isOpen={overlay.value === '1'}
      onOpenChange={overlay.onOpenChange}
      isDismissable={!create.isPending}
      isKeyboardDismissDisabled={create.isPending}
      footer={
        <>
          <Button slot="close">{N.cancel}</Button>
          <Button variant="primary" isPending={create.isPending} pendingLabel={N.creating} onPress={submit} {...viewOnlyProps(viewOnly)}>
            {N.submit}
          </Button>
        </>
      }
    >
      <Stack gap="block">
        <TextField label={N.fields.name} description={requiredHelp()} value={values.name} onChange={(value) => set('name', value)} isRequired autoFocus {...fieldError(shown.name)} />
        <RadioGroup label={N.fields.scope} value={values.scope} onChange={(value) => set('scope', value === 'departments' ? 'departments' : 'everyone')} layout="stacked" {...fieldError(shown.scope ?? server.scope)}>
          <Radio value="everyone">{options.data ? N.fields.everyone(options.data.everyone) : N.fields.everyoneWord}</Radio>
          <Radio value="departments">{N.fields.departments}</Radio>
        </RadioGroup>
        {values.scope === 'departments' ? (
          options.isError ? (
            <InlineMessage variant="warning">{N.optionsFailed}</InlineMessage>
          ) : (
            <CheckboxGroup label={N.fields.departmentList} description={requiredHelp()} value={values.departmentIds} onChange={(value) => set('departmentIds', value)} isRequired {...fieldError(shown.departmentIds ?? server.departmentIds)}>
              {departments.map((department) => (
                <Checkbox key={department.id} value={department.id} label={N.fields.department(department.name, N.peopleIn(department.people))} />
              ))}
            </CheckboxGroup>
          )
        ) : null}
        <Hint as="p">{N.defaults(formatDate(values.periodFrom, { dense: true }), formatDate(values.periodTo, { dense: true }), formatDate(values.selfDueOn, { dense: true }), formatDate(values.managerDueOn, { dense: true }))}</Hint>
        <MoreOptions label={N.more} forceOpen={dateErrors.some((message) => message !== undefined)}>
          <div className={styles.pair}>
            <DateInput label={N.fields.from} description={requiredHelp()} value={values.periodFrom} onChange={(value) => set('periodFrom', value)} isRequired {...fieldError(shown.periodFrom)} />
            <DateInput label={N.fields.to} description={requiredHelp()} value={values.periodTo} onChange={(value) => set('periodTo', value)} isRequired {...fieldError(shown.periodTo ?? server.periodTo)} />
          </div>
          <div className={styles.pair}>
            <DateInput label={N.fields.selfDue} description={requiredHelp()} value={values.selfDueOn} onChange={(value) => set('selfDueOn', value)} isRequired {...fieldError(shown.selfDueOn)} />
            <DateInput label={N.fields.managerDue} description={requiredHelp()} value={values.managerDueOn} onChange={(value) => set('managerDueOn', value)} isRequired {...fieldError(shown.managerDueOn ?? server.managerDueOn)} />
          </div>
        </MoreOptions>
        <WriteError message={refused.length === 0 ? writeMessage(create.error) : null} />
      </Stack>
    </Drawer>
  );
}
