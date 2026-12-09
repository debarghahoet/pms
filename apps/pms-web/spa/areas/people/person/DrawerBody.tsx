import { Button, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import { PersonBody } from './PersonBody.tsx';
import { PersonBodySkeleton } from './PersonBodySkeleton.tsx';
import type { PersonRead } from './usePersonRead.ts';

export interface DrawerBodyProps {
  read: PersonRead;
  isAdmin: boolean;
  hrefOf: (id: string) => string;
}

/** What the drawer shows for the person's read: the details, their boxes while it is read, or why there are none. */
export function DrawerBody({ read, isAdmin, hrefOf }: DrawerBodyProps): ReactNode {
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
  if (read.data === undefined) return <PersonBodySkeleton admin={isAdmin} />;
  // the drawer's title is an <h2>, so the headings inside are <h3>
  return <PersonBody data={read.data} admin={isAdmin ? (read.row ?? null) : undefined} hrefOf={hrefOf} headingLevel={3} />;
}
