// SCR-04 when it won't open (09 SCR-04 "Waived", §9.5 "Window closed"; view-only): the start's outcome, in the route's place.
import { Link, OutcomePage } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CLOSED, EDITOR } from '../copy.ts';
import { useOutcomeTitle } from './useOutcomeTitle.ts';

const startApi = getRouteApi('/signed-in/check-ins/$assignmentId/edit');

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
