// A department's self feedback questions in its table row (pilot, decision P10): who it is asked by (the company's or its own) and the button that opens the drawer.
// A quiet button, not a labelled control: a label would make the row two lines high. Its name says whose.
import type { PilotSfDepartmentSet } from '@pms/contracts/api';
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';

export interface SfQuestionsCellProps {
  departmentName: string;
  /** The department's set; undefined while the read is on its way. */
  set: PilotSfDepartmentSet | undefined;
  onOpen: () => void;
}

export function SfQuestionsCell({ departmentName, set, onOpen }: SfQuestionsCellProps): ReactNode {
  const words = PEOPLE.departments.sfq;
  if (set === undefined) return <span>—</span>;
  const label = set.own ? words.own(set.questions.length) : words.company;
  return (
    <Button variant="quiet" size="sm" aria-label={`${label}: ${words.openFor(departmentName)}`} onPress={onOpen}>
      {label}
    </Button>
  );
}
