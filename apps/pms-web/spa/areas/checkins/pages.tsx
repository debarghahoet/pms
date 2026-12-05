// The check-ins area's chunk (D80): the start's outcome, the record (with its draft's editor) and the amend.
import { Link, OutcomePage } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CLOSED, EDITOR } from './copy.ts';
import { useOutcomeTitle } from './parts.tsx';

export { AmendPage } from './amend.tsx';
export { RecordPage } from './record.tsx';

const startApi = getRouteApi('/signed-in/check-ins/$assignmentId/edit');

/** SCR-04 when it won't open (09 SCR-04 "Waived", §9.5 "Window closed"): the start's outcome, in the route's place. */
export function StartPage(): ReactNode {
  const { closed } = startApi.useLoaderData();
  const { title, body } = CLOSED[closed];
  useOutcomeTitle(title);
  return (
    <OutcomePage
      title={title}
      actions={
        <Link variant="standalone" href={EDITOR.back.href}>
          {EDITOR.back.label}
        </Link>
      }
    >
      {body}
    </OutcomePage>
  );
}
