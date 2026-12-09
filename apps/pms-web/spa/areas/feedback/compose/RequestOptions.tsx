// The new-request form's options, behind "More options": a self assessment, the due date and who sees reviewers' names.
// All have defaults, so a request goes out without opening it; it opens itself when the due date has a problem.
import { Checkbox, DateInput, Radio, RadioGroup } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { MoreOptions } from '../../_kit/parts.tsx';
import { fieldError } from '../common/fields.ts';
import { FEEDBACK } from '../copy.ts';
import type { Anonymity } from './request.ts';

export interface RequestOptionsProps {
  includeSelf: boolean;
  dueOn: string;
  anonymity: Anonymity;
  dueError: string | undefined;
  onIncludeSelf: (value: boolean) => void;
  onDueOn: (value: string) => void;
  onAnonymity: (value: Anonymity) => void;
}

export function RequestOptions({ includeSelf, dueOn, anonymity, dueError, onIncludeSelf, onDueOn, onAnonymity }: RequestOptionsProps): ReactNode {
  return (
    <MoreOptions label={FEEDBACK.newRequest.more} forceOpen={dueError !== undefined}>
      <Checkbox label={FEEDBACK.newRequest.includeSelf} description={FEEDBACK.newRequest.includeSelfHelp} isSelected={includeSelf} onChange={onIncludeSelf} />
      <DateInput label={FEEDBACK.newRequest.due} value={dueOn} onChange={onDueOn} min={istToday()} description={FEEDBACK.newRequest.dueHelp} {...fieldError(dueError)} />
      <RadioGroup label={FEEDBACK.newRequest.anonymity} layout="stacked" value={anonymity} onChange={(value) => onAnonymity(value === 'named' ? 'named' : 'anonymous')}>
        <Radio value="anonymous" description={FEEDBACK.newRequest.anonymousHelp}>
          {FEEDBACK.newRequest.anonymous}
        </Radio>
        <Radio value="named" description={FEEDBACK.newRequest.namedHelp}>
          {FEEDBACK.newRequest.named}
        </Radio>
      </RadioGroup>
    </MoreOptions>
  );
}
