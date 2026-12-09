// The Comments tab: the thread, newest last as the server sends it, and the form under it. A comment's Delete is named for
// its author, so a list of them is never a row of identical buttons.
import { Button, Timeline, type TimelineEntry } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { formatDateTime } from '../../../format.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PanelEmpty } from '../components/PanelEmpty.tsx';
import { GOALS } from '../copy.ts';
import { useComments } from '../queries.ts';
import { CommentComposer } from './CommentComposer.tsx';
import { DeleteCommentDialog } from './DeleteCommentDialog.tsx';
import { PanelState } from './PanelState.tsx';
import styles from './detail.module.css';

export function CommentsPanel({ id }: { id: string }): ReactNode {
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const read = useComments(id);
  const [deleting, setDeleting] = useState<string | null>(null);
  const entries: TimelineEntry[] = (read.data?.items ?? []).map((comment) => {
    const mine = comment.author.id === session.person.id;
    return {
      id: comment.id,
      title: mine ? GOALS.comments.you : comment.author.displayName,
      meta: formatDateTime(comment.createdAt),
      body: (
        <div className={styles.commentRow}>
          <p className={styles.commentBody}>{comment.body}</p>
          {comment.canDelete ? (
            <Button size="sm" variant="quiet" aria-label={GOALS.comments.deleteLabel(mine ? null : comment.author.displayName)} onPress={() => setDeleting(comment.id)} {...viewOnlyProps(viewOnly)}>
              {GOALS.comments.delete}
            </Button>
          ) : null}
        </div>
      ),
    };
  });
  return (
    <div className={styles.block}>
      <PanelState read={read} failed={GOALS.comments.failed}>
        <Timeline label={GOALS.comments.label} entries={entries} empty={<PanelEmpty title={GOALS.comments.empty.title}>{GOALS.comments.empty.body}</PanelEmpty>} />
      </PanelState>
      <CommentComposer id={id} />
      {deleting === null ? null : <DeleteCommentDialog commentId={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
