// The slot on a report's page (`/team/$personId`): the "Self feedback" section. To ask for it (or withdraw the request while it is open),
// their latest submissions, and a reply to each, which the direct manager may write and edit. The chain above and admins read only.
// The section holds its place with bars while it reads, so the page below it does not move; for someone who may not see the person it is nothing.
import type { PilotSelfFeedback } from '@pms/contracts/api';
import { Button, Card, SkeletonBar, SummaryList, PlainText, toast } from '@pms/ui';
import { type ReactNode, useRef, useState } from 'react';
import { Section } from '../../../shared/layout.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { AskDrawer } from '../components/AskDrawer.tsx';
import { submissionRows } from '../components/DetailDrawer.tsx';
import { ReplyDrawer } from '../components/ReplyDrawer.tsx';
import styles from '../components/self-feedback.module.css';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { useWithdraw } from '../mutations.ts';
import { usePersonSelfFeedback } from '../queries.ts';

/** How many of the latest submissions the section lists. */
const LISTED = 3;

export interface TeamPersonSelfFeedbackProps {
  personId: string;
}

export function TeamPersonSelfFeedback({ personId }: TeamPersonSelfFeedbackProps): ReactNode {
  const read = usePersonSelfFeedback(personId);
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const [asking, setAsking] = useState(false);
  const [replying, setReplying] = useState<string | null>(null);
  const lastReply = useRef<PilotSelfFeedback | null>(null);
  const withdraw = useWithdraw(() => toast.success(COPY.section.withdrawn));

  if (read.isError) return null; // not theirs to see: nothing, as the page itself says
  const view = read.data;
  if (view === undefined) {
    return (
      <Section title={COPY.section.title} note={COPY.section.note}>
        <Card padding="sm">
          <SkeletonBar width="40%" />
        </Card>
      </Section>
    );
  }
  const open = view.open;
  const mine = open !== null && open.requestedBy?.id === session.person.id;
  const action = view.canAsk ? (
    <Button {...viewOnlyProps(viewOnly)} onPress={() => setAsking(true)}>
      {COPY.section.ask}
    </Button>
  ) : mine ? (
    <Button {...viewOnlyProps(viewOnly)} isPending={withdraw.isPending} pendingLabel={COPY.section.withdrawing} onPress={() => withdraw.mutate(open.id)}>
      {COPY.section.withdraw}
    </Button>
  ) : undefined;
  const items = view.items.slice(0, LISTED);
  const replyItem = items.find((item) => item.id === replying);
  if (replyItem !== undefined) lastReply.current = replyItem; // kept while the drawer fades out
  return (
    <Section title={COPY.section.title} note={COPY.section.note} action={action}>
      {open === null ? null : (
        <Card padding="sm" heading={COPY.section.openHeading(open.requestedAt ?? '')} headingLevel={3}>
          {open.requestNote === null ? null : <p>{COPY.section.openNote(open.requestNote)}</p>}
        </Card>
      )}
      {items.length === 0 && open === null ? <p>{COPY.section.none}</p> : null}
      <ul className={styles.items} role="list">
        {items.map((item) => (
          <li key={item.id}>
            <SubmissionCard item={item} canReply={view.canReply} onReply={() => setReplying(item.id)} />
          </li>
        ))}
      </ul>
      <AskDrawer person={view.person} isOpen={asking} onOpenChange={setAsking} />
      <ReplyDrawer item={replyItem ?? lastReply.current} isOpen={replyItem !== undefined} onClose={() => setReplying(null)} />
    </Section>
  );
}

function SubmissionCard({ item, canReply, onReply }: { item: PilotSelfFeedback; canReply: boolean; onReply: () => void }): ReactNode {
  const viewOnly = useViewOnly();
  const { session } = useWorkspace();
  const reply = item.reply;
  const replyTerm = reply === null ? COPY.list.reply : reply.by.id === session.person.id ? COPY.section.replyBy(reply.at) : COPY.section.replyByOther(reply.by.displayName, reply.at);
  return (
    <Card
      padding="sm"
      heading={item.submittedAt === null ? COPY.title : COPY.section.given(item.submittedAt)}
      headingLevel={3}
      footer={
        canReply ? (
          <Button {...viewOnlyProps(viewOnly)} onPress={onReply}>
            {reply === null ? COPY.section.reply : COPY.section.editReply}
          </Button>
        ) : undefined
      }
    >
      <div className={styles.facts}>
        <SummaryList items={submissionRows(item, 'theirs')} />
        <SummaryList items={[{ term: replyTerm, value: reply === null ? COPY.detail.noReply : <PlainText text={reply.comment} /> }]} />
      </div>
    </Card>
  );
}
