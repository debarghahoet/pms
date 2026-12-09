// "This meeting only" or "this and all following": the choice a change to a repeating meeting asks for.
import type { WsMeetingScope } from '@pms/contracts/api';
import { Radio, RadioGroup } from '@pms/ui';
import type { ReactNode } from 'react';

export interface ScopeChoiceProps {
  value: WsMeetingScope;
  onChange: (scope: WsMeetingScope) => void;
  labels: { group: string; thisOnly: string; thisOnlyHelp?: string; following: string; followingHelp?: string };
}

export function ScopeChoice({ value, onChange, labels }: ScopeChoiceProps): ReactNode {
  return (
    <RadioGroup label={labels.group} layout="stacked" value={value} onChange={(next) => onChange(next === 'following' ? 'following' : 'this')}>
      <Radio value="this" {...(labels.thisOnlyHelp === undefined ? {} : { description: labels.thisOnlyHelp })}>
        {labels.thisOnly}
      </Radio>
      <Radio value="following" {...(labels.followingHelp === undefined ? {} : { description: labels.followingHelp })}>
        {labels.following}
      </Radio>
    </RadioGroup>
  );
}
