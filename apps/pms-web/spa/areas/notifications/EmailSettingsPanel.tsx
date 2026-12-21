// The admin's "Email" panel at the foot of the Notifications page (P12; API-409 and API-410): what the site does with email in one sentence,
// the outbox's counts of the pilot's emails, and the pause switch (pausing asks first; resuming does not). The page renders it for admins
// without props, so it reads for itself. Its boxes are the same loading, loaded and failed: the sentence holds two lines, the counts always
// show five figures, and the switch is always there.
import { Button, Card, Checkbox, Dialog, InlineMessage, SkeletonBar, SummaryList, type SummaryItem, useSkeleton } from '@pms/ui';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { formatCount } from '../../format.ts';
import { writeMessage } from '../../shared/write.ts';
import { EMAIL_SETTINGS as COPY } from './emailCopy.ts';
import { useEmailSettings, usePauseEmail } from './emailSettings.ts';
import styles from './emailSettings.module.css';

const ORDER = ['pending', 'sent', 'failed', 'captured', 'suppressed'] as const;

export function EmailSettingsPanel(): ReactNode {
  const settings = useEmailSettings();
  const [confirming, setConfirming] = useState(false);
  const pause = usePauseEmail(() => setConfirming(false));
  const resume = usePauseEmail();
  const loading = settings.isPending;
  const skeleton = useSkeleton(loading);
  const data = settings.data;

  const sentence = settings.isError ? null : data === undefined ? <SkeletonBar width="70%" /> : data.emailPaused ? COPY.mode.paused : COPY.mode[data.mode];
  const items: SummaryItem[] = ORDER.map((status) => ({
    term: COPY.counts[status],
    value: data === undefined ? (loading ? <SkeletonBar width="40%" /> : '—') : formatCount(data.outbox[status]),
  }));

  return (
    <Card as="section" padding="sm" icon="settings" heading={COPY.heading}>
      <div className={styles.panel} {...skeleton}>
        <div className={styles.slot}>
          {settings.isError ? <InlineMessage variant="error">{COPY.failed}</InlineMessage> : <p className={styles.mode}>{sentence}</p>}
        </div>
        <SummaryList variant="tiles" items={items} />
        <Checkbox
          label={COPY.pause.label}
          description={COPY.pause.description}
          isSelected={data?.emailPaused ?? false}
          onChange={(selected) => {
            if (data === undefined) return;
            if (selected) {
              pause.reset();
              setConfirming(true);
            }
            else resume.mutate(false);
          }}
          {...(resume.isError ? { errorMessage: writeMessage(resume.error, COPY.pause.notSaved) ?? COPY.pause.notSaved } : {})}
        />
      </div>
      <Dialog
        variant="confirm"
        title={COPY.confirm.title}
        description={COPY.confirm.body}
        isOpen={confirming}
        onOpenChange={(open) => {
          if (!open && !pause.isPending) setConfirming(false);
        }}
        isKeyboardDismissDisabled={pause.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {COPY.confirm.keep}
            </Button>
            <Button variant="primary" isPending={pause.isPending} pendingLabel={COPY.confirm.going} onPress={() => pause.mutate(true)}>
              {COPY.confirm.go}
            </Button>
          </>
        }
      >
        {pause.isError ? (
          <InlineMessage variant="error" live>
            {writeMessage(pause.error, COPY.pause.notSaved) ?? COPY.pause.notSaved}
          </InlineMessage>
        ) : null}
      </Dialog>
    </Card>
  );
}
