import { WS_TARGET_MAX_SUBJECTS, type WsTargetSubjects } from '@pms/contracts/api';
import { Button, Checkbox, CheckboxGroup, InlineMessage, ScrollArea, SkeletonBar, TextField } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted } from '../components/text.tsx';
import { TARGETS } from '../copy.ts';
import { FormStack } from './FormStack.tsx';
import styles from './forms.module.css';

type Person = WsTargetSubjects['items'][number];

export interface PeopleFieldProps {
  /** The people to choose from, or undefined until they have been read. */
  people: readonly Person[] | undefined;
  status: 'pending' | 'error' | 'ready';
  onRetry: () => void;
  search: string;
  onSearch: (search: string) => void;
  /** The ids chosen. */
  value: readonly string[];
  onChange: (ids: string[]) => void;
  errorMessage: string | undefined;
}

/** A searchable list of people with a tick for each: loading, failed and empty in the list's own box, so the form never changes height. */
export function PeopleField({ people, status, onRetry, search, onSearch, value, onChange, errorMessage }: PeopleFieldProps): ReactNode {
  const needle = search.trim().toLocaleLowerCase();
  const shown = (people ?? []).filter((person) => needle === '' || person.displayName.toLocaleLowerCase().includes(needle));
  return (
    <FormStack>
      <TextField type="search" label={TARGETS.form.search} value={search} onChange={onSearch} />
      <CheckboxGroup
        label={TARGETS.form.people}
        description={TARGETS.form.peopleHelp(WS_TARGET_MAX_SUBJECTS, value.length)}
        value={[...value]}
        onChange={onChange}
        {...(errorMessage ? { errorMessage } : {})}
      >
        <div className={styles.people}>
          <ScrollArea aria-label={TARGETS.form.people}>
            <div className={styles.list}>
              {status === 'error' ? (
                <InlineMessage variant="error" actions={<Button size="sm" onPress={onRetry}>{TARGETS.tryAgain}</Button>}>
                  {TARGETS.failed}
                </InlineMessage>
              ) : status === 'pending' ? (
                <>
                  <SkeletonBar width="60%" />
                  <SkeletonBar width="45%" />
                  <SkeletonBar width="55%" />
                </>
              ) : people?.length === 0 ? (
                <Muted>{TARGETS.form.noPeople}</Muted>
              ) : shown.length === 0 ? (
                <Muted>{TARGETS.form.noMatch}</Muted>
              ) : (
                shown.map((person) => <Checkbox key={person.id} value={person.id} label={person.displayName} {...(person.designation ? { description: person.designation } : {})} />)
              )}
            </div>
          </ScrollArea>
        </div>
      </CheckboxGroup>
    </FormStack>
  );
}
