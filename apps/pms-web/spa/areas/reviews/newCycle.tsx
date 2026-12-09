// The new-cycle drawer, opened by `?new=1`: a name, the period, the two due dates and who is in it. Everything but the name
// starts filled in (the half-year today is in, due in two and four weeks, everyone active). Its checks run when the person
// presses Create and say what is wrong beside the field; a refusal from the API names its fields the same way.
import { WS_REVIEW_LIMITS, WS_REVIEWS_ENDPOINTS, type WsReviewCycleBody } from '@pms/contracts/api';
import { Button, Checkbox, CheckboxGroup, DateInput, Drawer, InlineMessage, Radio, RadioGroup, TextField, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { formatDate, istToday } from '../../format.ts';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { MoreOptions } from '../_kit/parts.tsx';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { REVIEWS } from './copy.ts';
import { cycleDefaults } from './model.ts';
import { optionsQuery } from './queries.ts';
import styles from './reviews.module.css';

const NEW = REVIEWS.cycles.new;
const error = (message: string | undefined): { errorMessage?: string } => (message === undefined ? {} : { errorMessage: message });

interface Errors {
  name?: string;
  periodFrom?: string;
  periodTo?: string;
  selfDueOn?: string;
  managerDueOn?: string;
  departmentIds?: string;
  scope?: string;
}

function check(values: WsReviewCycleBody): Errors {
  const found: Errors = {};
  if (values.name.trim() === '') found.name = NEW.errors.name;
  else if (values.name.trim().length > WS_REVIEW_LIMITS.name) found.name = NEW.errors.nameLong;
  if (values.periodFrom === '') found.periodFrom = NEW.errors.from;
  if (values.periodTo === '' || values.periodTo < values.periodFrom) found.periodTo = NEW.errors.to;
  if (values.selfDueOn === '') found.selfDueOn = NEW.errors.selfDue;
  if (values.managerDueOn === '' || values.managerDueOn < values.selfDueOn) found.managerDueOn = NEW.errors.managerDue;
  if (values.scope === 'departments' && values.departmentIds.length === 0) found.departmentIds = NEW.errors.departments;
  return found;
}

export function NewCycleDrawer(): ReactNode {
  const { api } = useWorkspace();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('new');
  const [values, setValues] = useState<WsReviewCycleBody>(() => ({ ...cycleDefaults(istToday()), scope: 'everyone', departmentIds: [] }));
  const [shown, setShown] = useState<Errors>({});
  const options = useQuery(optionsQuery(api));
  const departments = options.data?.departments ?? [];

  const create = useWrite(
    (client, body: WsReviewCycleBody, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-288'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews'], ['home']],
      onDone: (_data, body) => {
        overlay.close();
        toast.success(NEW.created(body.name), { description: NEW.createdNext });
      },
    },
  );

  const set = <K extends keyof WsReviewCycleBody>(key: K, value: WsReviewCycleBody[K]): void => {
    setValues((current) => ({ ...current, [key]: value }));
    setShown((current) => ({ ...current, [key]: undefined }));
  };

  const submit = (): void => {
    const body: WsReviewCycleBody = { ...values, name: values.name.trim(), departmentIds: values.scope === 'departments' ? values.departmentIds : [] };
    const found = check(body);
    setShown(found);
    if (Object.keys(found).length === 0) create.mutate(body);
  };

  // how many people the choice holds, to tell "nobody matches" from "more than a cycle holds"
  const peopleInScope =
    values.scope === 'everyone' ? (options.data?.everyone ?? 0) : departments.filter((d) => values.departmentIds.includes(d.id)).reduce((sum, d) => sum + d.people, 0);
  // what the API refused, in the form's own words, beside the field it named
  const refused = invalidFields(create.error);
  const server: Errors = {
    ...(refused.includes('periodTo') ? { periodTo: NEW.errors.to } : {}),
    ...(refused.includes('managerDueOn') ? { managerDueOn: NEW.errors.managerDue } : {}),
    ...(refused.includes('departmentIds') ? { departmentIds: NEW.errors.departments } : {}),
    ...(refused.includes('scope') ? { scope: peopleInScope > WS_REVIEW_LIMITS.people ? NEW.errors.tooMany : NEW.errors.people } : {}),
  };
  const message = writeMessage(create.error);
  const fieldless = refused.length === 0 ? message : null;

  return (
    <Drawer
      title={NEW.title}
      description={NEW.description}
      size="lg"
      isOpen
      onOpenChange={overlay.onOpenChange}
      isDismissable={!create.isPending}
      isKeyboardDismissDisabled={create.isPending}
      footer={
        <>
          <Button slot="close">{NEW.cancel}</Button>
          <Button variant="primary" isPending={create.isPending} pendingLabel={NEW.creating} onPress={submit} {...viewOnlyProps(viewOnly)}>
            {NEW.submit}
          </Button>
        </>
      }
    >
      <div className={styles.drawerBody}>
        <TextField label={NEW.fields.name} value={values.name} onChange={(value) => set('name', value)} isRequired autoFocus {...error(shown.name)} />
        <RadioGroup label={NEW.fields.scope} value={values.scope} onChange={(value) => set('scope', value === 'departments' ? 'departments' : 'everyone')} layout="stacked" {...error(shown.scope ?? server.scope)}>
          <Radio value="everyone">{options.data ? NEW.fields.everyone(options.data.everyone) : NEW.fields.everyoneWord}</Radio>
          <Radio value="departments">{NEW.fields.departments}</Radio>
        </RadioGroup>
        {values.scope === 'departments' ? (
          options.isError ? (
            <InlineMessage variant="warning">{NEW.optionsFailed}</InlineMessage>
          ) : (
            <CheckboxGroup label={NEW.fields.departmentList} value={values.departmentIds} onChange={(value) => set('departmentIds', value)} {...error(shown.departmentIds ?? server.departmentIds)}>
              {departments.map((department) => (
                <Checkbox key={department.id} value={department.id} label={`${department.name} (${NEW.peopleIn(department.people)})`} />
              ))}
            </CheckboxGroup>
          )
        ) : null}
        <p className={styles.muted}>{NEW.defaults(formatDate(values.periodFrom, { dense: true }), formatDate(values.periodTo, { dense: true }), formatDate(values.selfDueOn, { dense: true }), formatDate(values.managerDueOn, { dense: true }))}</p>
        <MoreOptions label={NEW.more} forceOpen={[shown.periodFrom, shown.periodTo, server.periodTo, shown.selfDueOn, shown.managerDueOn, server.managerDueOn].some((message) => message !== undefined)}>
          <div className={styles.pair}>
            <DateInput label={NEW.fields.from} value={values.periodFrom} onChange={(value) => set('periodFrom', value)} isRequired {...error(shown.periodFrom)} />
            <DateInput label={NEW.fields.to} value={values.periodTo} onChange={(value) => set('periodTo', value)} isRequired {...error(shown.periodTo ?? server.periodTo)} />
          </div>
          <div className={styles.pair}>
            <DateInput label={NEW.fields.selfDue} value={values.selfDueOn} onChange={(value) => set('selfDueOn', value)} isRequired {...error(shown.selfDueOn)} />
            <DateInput label={NEW.fields.managerDue} value={values.managerDueOn} onChange={(value) => set('managerDueOn', value)} isRequired {...error(shown.managerDueOn ?? server.managerDueOn)} />
          </div>
        </MoreOptions>
        {fieldless ? (
          <InlineMessage variant="error" live>
            {fieldless}
          </InlineMessage>
        ) : null}
      </div>
    </Drawer>
  );
}
