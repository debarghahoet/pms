// The short acknowledgement of a published result, a card of its own on the review page: an optional comment and one button.
// Acknowledging says the result was read; it is not agreement.
import { WS_REVIEW_LIMITS, type WsReviewDetail } from '@pms/contracts/api';
import { Button, Card, TextArea } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../../shared/viewAs/index.ts';
import { writeMessage } from '../../../../shared/write.ts';
import { fieldError, WriteError } from '../../components/fields.tsx';
import { ButtonRow, Stack } from '../../components/layout.tsx';
import { REVIEWS } from '../../copy.ts';
import { charLength } from '../../model.ts';
import { useAcknowledge } from '../../mutations.ts';

const A = REVIEWS.review.result.acknowledge;

export function AcknowledgeCard({ detail }: { detail: WsReviewDetail }): ReactNode {
  const viewOnly = useViewOnly();
  const [comment, setComment] = useState('');
  const [tooLong, setTooLong] = useState(false);
  const send = useAcknowledge(detail.id);
  const submit = (): void => {
    const over = charLength(comment) > WS_REVIEW_LIMITS.note;
    setTooLong(over);
    if (!over) send.mutate({ comment });
  };
  return (
    <Card headingLevel={2} heading={A.heading} description={A.note}>
      <Stack>
        <TextArea
          label={A.comment}
          description={`${A.commentHelp} ${REVIEWS.charCount(charLength(comment), WS_REVIEW_LIMITS.note)}`}
          value={comment}
          onChange={(value) => {
            setComment(value);
            setTooLong(false);
          }}
          {...fieldError(tooLong ? REVIEWS.review.tooLong(WS_REVIEW_LIMITS.note) : undefined)}
        />
        <ButtonRow>
          <Button variant="primary" isPending={send.isPending} pendingLabel={A.submitting} onPress={submit} {...viewOnlyProps(viewOnly)}>
            {A.submit}
          </Button>
        </ButtonRow>
        <WriteError message={writeMessage(send.error)} />
      </Stack>
    </Card>
  );
}
