// Adding a KPI (my own, or one assigned to a report) and editing one: a drawer with a title and a description. Editing also closes
// and reopens a KPI, and deletes one while it has no entries. An address key opens it (`?add=1`, `?edit=<id>`), so Back closes it.
import { PILOT_CHECKIN, PILOT_PERIOD, type PilotCheckin, type PilotKpi, type PilotPeriod } from '@pms/contracts/api';
import { Button, Dialog, Drawer, InlineMessage, Select, SelectItem, TextArea, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { ApiError } from '../../../apiClient.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { checkinWord, KPI_FORM, periodWord } from '../copy.ts';
import { useCreateKpi, useDeleteKpi, useUpdateKpi } from '../mutations.ts';
import styles from './kpis.module.css';

const FORM_ID = 'kpi-form';

export type KpiFormMode =
  | { kind: 'own'; personId: string }
  | { kind: 'assign'; personId: string; personName: string }
  | { kind: 'edit'; kpi: PilotKpi };

export interface KpiFormDrawerProps {
  mode: KpiFormMode;
  /** The period a new KPI starts with: the person's department's. */
  defaultPeriod: PilotPeriod;
  /** The check-in cadence a new KPI starts with: the person's department's. */
  defaultCheckin: PilotCheckin;
  isOpen: boolean;
  /** Closes the drawer: the address does it. */
  onClose: () => void;
}

/** What a refused write says, in the form's words where it has them. */
function failureOf(error: unknown): string | null {
  if (error instanceof ApiError && error.kind === 'rejected') {
    if (error.code === 'CONFLICT_STALE') return KPI_FORM.stale;
    if (error.code === 'CONFLICT_STATE') return KPI_FORM.limit;
  }
  return writeMessage(error);
}

export function KpiFormDrawer({ mode, defaultPeriod, defaultCheckin, isOpen, onClose }: KpiFormDrawerProps): ReactNode {
  const viewOnly = useViewOnly();
  const kpi = mode.kind === 'edit' ? mode.kpi : null;
  const [title, setTitle] = useState(kpi?.title ?? '');
  const [description, setDescription] = useState(kpi?.description ?? '');
  const [period, setPeriod] = useState<PilotPeriod>(kpi?.period ?? defaultPeriod);
  const [checkin, setCheckin] = useState<PilotCheckin>(kpi?.checkin ?? defaultCheckin);
  const [shown, setShown] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // a new opening starts clean (or with the KPI as it is now)
  const id = kpi?.id;
  const version = kpi?.version;
  useEffect(() => {
    if (isOpen) {
      setTitle(kpi?.title ?? '');
      setDescription(kpi?.description ?? '');
      setPeriod(kpi?.period ?? defaultPeriod);
      setCheckin(kpi?.checkin ?? defaultCheckin);
      setShown(false);
      setConfirming(false);
    }
  }, [isOpen, id, version, defaultPeriod, defaultCheckin]);

  const create = useCreateKpi(() => {
    toast.success(mode.kind === 'assign' ? KPI_FORM.assigned(mode.personName) : KPI_FORM.added);
    onClose();
  });
  const update = useUpdateKpi((_data, variables) => {
    toast.success(variables.body.state === 'closed' ? KPI_FORM.closed : variables.body.state === 'active' ? KPI_FORM.reopened : KPI_FORM.saved);
    onClose();
  });
  const remove = useDeleteKpi(() => {
    toast.success(KPI_FORM.deleted);
    setConfirming(false);
    onClose();
  });
  const pending = create.isPending || update.isPending || remove.isPending;
  const error = create.error ?? update.error ?? remove.error;
  const titleBad = shown && (title.trim() === '' || title.trim().length > 120);
  const fieldError = titleBad ? KPI_FORM.errors.title : invalidFields(error).includes('title') ? KPI_FORM.errors.title : undefined;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (title.trim() === '' || title.trim().length > 120) return;
    const text = description.trim();
    if (mode.kind !== 'edit') {
      create.mutate({ personId: mode.personId, title: title.trim(), period, checkin, ...(text === '' ? {} : { description: text }) });
    } else {
      update.mutate({ id: mode.kpi.id, body: { version: mode.kpi.version, title: title.trim(), description: text, period, checkin } });
    }
  };

  const heading =
    mode.kind === 'own' ? KPI_FORM.addOwnTitle : mode.kind === 'assign' ? KPI_FORM.assignTitle(mode.personName) : KPI_FORM.editTitle;
  const help = mode.kind === 'own' ? KPI_FORM.addOwnHelp : mode.kind === 'assign' ? KPI_FORM.assignHelp : KPI_FORM.editHelp;
  const submitLabel = mode.kind === 'edit' ? KPI_FORM.save : mode.kind === 'assign' ? KPI_FORM.assign : KPI_FORM.add;
  const pendingLabel = mode.kind === 'edit' ? KPI_FORM.saving : mode.kind === 'assign' ? KPI_FORM.assigning : KPI_FORM.adding;
  const message = failureOf(error);

  return (
    <>
      <Drawer
        title={heading}
        description={help}
        isOpen={isOpen && !confirming}
        onOpenChange={(open) => !open && !pending && onClose()}
        isDismissable={!pending}
        isKeyboardDismissDisabled={pending}
        footer={
          <>
            <Button slot="close">{KPI_FORM.cancel}</Button>
            {kpi !== null && kpi.canDelete ? (
              <Button variant="danger" onPress={() => setConfirming(true)} {...viewOnlyProps(viewOnly)}>
                {KPI_FORM.remove}
              </Button>
            ) : null}
            {kpi !== null ? (
              <Button
                isPending={update.isPending && update.variables?.body.state !== undefined}
                pendingLabel={kpi.state === 'active' ? KPI_FORM.closing : KPI_FORM.reopening}
                onPress={() => update.mutate({ id: kpi.id, body: { version: kpi.version, state: kpi.state === 'active' ? 'closed' : 'active' } })}
                {...viewOnlyProps(viewOnly)}
              >
                {kpi.state === 'active' ? KPI_FORM.closeKpi : KPI_FORM.reopen}
              </Button>
            ) : null}
            <Button variant="primary" type="submit" form={FORM_ID} isPending={(create.isPending || update.isPending) && update.variables?.body.state === undefined} pendingLabel={pendingLabel} {...viewOnlyProps(viewOnly)}>
              {submitLabel}
            </Button>
          </>
        }
      >
        {isOpen ? (
          <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
            <TextField label={KPI_FORM.title} description={KPI_FORM.titleHelp} value={title} onChange={setTitle} isRequired autoFocus {...(fieldError === undefined ? {} : { errorMessage: fieldError })} />
            <Select<{ id: string; name: string }>
              label={KPI_FORM.period}
              description={KPI_FORM.periodHelp}
              items={PILOT_PERIOD.map((id) => ({ id, name: periodWord(id) }))}
              value={period}
              onChange={(key) => key !== null && setPeriod(PILOT_PERIOD.find((candidate) => candidate === key) ?? period)}
            >
              {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
            </Select>
            <Select<{ id: string; name: string }>
              label={KPI_FORM.checkin}
              description={KPI_FORM.checkinHelp}
              items={PILOT_CHECKIN.map((id) => ({ id, name: checkinWord(id) }))}
              value={checkin}
              onChange={(key) => key !== null && setCheckin(PILOT_CHECKIN.find((candidate) => candidate === key) ?? checkin)}
            >
              {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
            </Select>
            <TextArea label={KPI_FORM.description} description={KPI_FORM.descriptionHelp} value={description} onChange={setDescription} />
            {kpi !== null && !kpi.canDelete && kpi.canEdit ? <p className={styles.muted}>{KPI_FORM.cannotDelete}</p> : null}
            {message === null ? null : (
              <InlineMessage variant="error" live>
                {message}
              </InlineMessage>
            )}
          </form>
        ) : null}
      </Drawer>
      <Dialog
        variant="confirm"
        title={KPI_FORM.confirmDelete.title}
        description={KPI_FORM.confirmDelete.body}
        isOpen={confirming}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setConfirming(false);
        }}
        isKeyboardDismissDisabled={remove.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {KPI_FORM.confirmDelete.keep}
            </Button>
            <Button variant="danger" isPending={remove.isPending} pendingLabel={KPI_FORM.confirmDelete.working} onPress={() => kpi !== null && remove.mutate(kpi.id)}>
              {KPI_FORM.confirmDelete.confirm}
            </Button>
          </>
        }
      >
        {remove.error === null || failureOf(remove.error) === null ? null : (
          <InlineMessage variant="error" live>
            {failureOf(remove.error)}
          </InlineMessage>
        )}
      </Dialog>
    </>
  );
}
