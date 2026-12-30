import { Button, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import { PersonBody } from './PersonBody.tsx';
import { PersonBodySkeleton } from './PersonBodySkeleton.tsx';
import { useKekaCheck } from './useKekaCheck.ts';
import { useCannotSignIn, useSignInProblems } from './useSignInProblems.ts';
import type { PersonRead } from './usePersonRead.ts';

export interface DrawerBodyProps {
  /** The person the drawer is for. */
  id: string;
  read: PersonRead;
  isAdmin: boolean;
  hrefOf: (id: string) => string;
}

/** What the drawer shows for the person's read: the details, their boxes while it is read, or why there are none. */
export function DrawerBody({ id, read, isAdmin, hrefOf }: DrawerBodyProps): ReactNode {
  // the rows only some people have, from what is already read, so the skeleton has them where the loaded details will
  const kekaCheck = useKekaCheck(id, isAdmin);
  const problems = useSignInProblems(id, isAdmin);
  const listedCannot = useCannotSignIn(id, isAdmin);
  const signInRow = isAdmin && (read.row == null ? listedCannot : read.row.canSignIn === false);
  if (read.failed) {
    return read.missing ? (
      <InlineMessage variant="info" live>
        {PEOPLE.details.missing}
      </InlineMessage>
    ) : (
      <InlineMessage
        variant="error"
        live
        actions={
          <Button size="sm" onPress={read.retry}>
            {PEOPLE.tryAgain}
          </Button>
        }
      >
        {PEOPLE.details.failed}
      </InlineMessage>
    );
  }
  if (read.data === undefined) return <PersonBodySkeleton admin={isAdmin} signInRow={signInRow} problems={problems} kekaCheck={kekaCheck} />;
  // the drawer's title is an <h2>, so the headings inside are <h3>
  return <PersonBody data={read.data} admin={isAdmin ? (read.row ?? null) : undefined} hrefOf={hrefOf} headingLevel={3} />;
}
