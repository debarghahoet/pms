// The comment form under the thread: one field and its button. What was typed stays when the server refuses, and a comment
// over its limit says how far over it is.
import { WS_OKR_LIMITS } from '@pms/contracts/api';
import { Button, TextArea, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWrite } from '../../../shared/write.ts';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { overLimit } from '../forms/validation.ts';
import { GOAL_READS, postComment } from '../queries.ts';
import styles from './detail.module.css';

export function CommentComposer({ id }: { id: string }): ReactNode {
  const viewOnly = useViewOnly();
  const [text, setText] = useState('');
  const post = useWrite(postComment, {
    invalidates: GOAL_READS,
    onDone: () => {
      setText('');
      toast.success(GOALS.comments.posted);
    },
  });
  const tooLong = overLimit(text.trim(), WS_OKR_LIMITS.comment);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (text.trim() !== '' && tooLong === undefined) post.mutate({ id, body: text.trim() });
  };
  return (
    <form className={styles.comment} onSubmit={submit} noValidate>
      <TextArea label={GOALS.comments.field} value={text} onChange={setText} {...(tooLong === undefined ? {} : { errorMessage: tooLong })} />
      <Button type="submit" variant="secondary" isPending={post.isPending} pendingLabel={GOALS.comments.posting} {...viewOnlyProps(viewOnly)}>
        {GOALS.comments.post}
      </Button>
      <Refusal error={post.error} />
    </form>
  );
}
