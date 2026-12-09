// The new-request form's reviewers: pick a person and their relationship, add them, and see who is chosen. It holds
// nothing of its own: the form keeps the list, so a person picked but not yet added still counts when it is sent.
import { Button, InlineMessage, Select, SelectItem, StatusChip } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { Block } from '../common/Block.tsx';
import { fieldError } from '../common/fields.ts';
import { ReviewerList, ReviewerRow } from '../common/ReviewerRow.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import styles from './compose.module.css';
import type { AddableRelationship, ChosenReviewer } from './request.ts';

const ADDABLE: readonly { id: AddableRelationship; name: string }[] = [
  { id: 'peer', name: FEEDBACK.relationship.peer },
  { id: 'manager', name: FEEDBACK.relationship.manager },
  { id: 'report', name: FEEDBACK.relationship.report },
  { id: 'other', name: FEEDBACK.relationship.other },
];

export interface ReviewersGroupProps {
  reviewers: readonly ChosenReviewer[];
  /** How many will be asked, counting a person picked but not yet added. */
  count: number;
  max: number;
  candidate: PickedPerson | null;
  relationship: AddableRelationship;
  /** People who cannot be added: the subject and those already chosen. */
  excludeIds: readonly string[];
  /** The picker's own message ("Choose the person to add"). */
  pickError: string | undefined;
  /** The group's message: none chosen, too many, or one refused. */
  error: string | undefined;
  onCandidate: (person: PickedPerson | null) => void;
  onRelationship: (relationship: AddableRelationship) => void;
  onAdd: () => void;
  onRemove: (personId: string) => void;
}

export function ReviewersGroup({ reviewers, count, max, candidate, relationship, excludeIds, pickError, error, onCandidate, onRelationship, onAdd, onRemove }: ReviewersGroupProps): ReactNode {
  // a problem is announced by the form when it is sent (announceProblems), so it needs no live region of its own; it is
  // tied to the group, and drawn with the error icon and its words, never in colour alone
  const errorId = useId();
  const hint = error === undefined && reviewers.length === 0 ? FEEDBACK.newRequest.none : null;
  return (
    <Block title={FEEDBACK.newRequest.reviewers} describedBy={error === undefined ? undefined : errorId}>
      <p className={text.muted}>{FEEDBACK.newRequest.reviewersHelp(count, max)}</p>
      <div className={styles.addRow}>
        <PersonPicker label={FEEDBACK.newRequest.addPerson} value={candidate} onChange={onCandidate} {...fieldError(pickError)} excludeIds={[...excludeIds]} />
        <Select<{ id: string; name: string }>
          label={FEEDBACK.newRequest.addRelationship}
          items={ADDABLE}
          value={relationship}
          onChange={(key) => onRelationship(ADDABLE.find((option) => option.id === key)?.id ?? 'peer')}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
        <Button onPress={onAdd}>{FEEDBACK.newRequest.add}</Button>
      </div>
      {reviewers.length === 0 ? null : (
        <ReviewerList label={FEEDBACK.newRequest.reviewers}>
          {reviewers.map((chosen) => (
            <ReviewerRow key={chosen.person.id} name={chosen.person.displayName}>
              <StatusChip>{FEEDBACK.relationship[chosen.relationship]}</StatusChip>
              <Button size="sm" variant="quiet" aria-label={FEEDBACK.newRequest.remove(chosen.person.displayName)} onPress={() => onRemove(chosen.person.id)}>
                {FEEDBACK.newRequest.removeLabel}
              </Button>
            </ReviewerRow>
          ))}
        </ReviewerList>
      )}
      {hint === null ? null : <p className={text.muted}>{hint}</p>}
      {error === undefined ? null : (
        <div id={errorId}>
          <InlineMessage variant="error">{error}</InlineMessage>
        </div>
      )}
    </Block>
  );
}
