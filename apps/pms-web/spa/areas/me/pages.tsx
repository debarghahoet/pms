// The me area's chunk: the page for the address /me, a pointer to Home, which carries the person's performance summary.
import { Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { ME } from './copy.ts';

export function MePage(): ReactNode {
  return (
    <Page title={ME.title}>
      <PageEmpty
        title={ME.empty.title}
        action={
          <Link variant="standalone" goTo href="/home">
            {ME.empty.action}
          </Link>
        }
      >
        {ME.empty.body}
      </PageEmpty>
    </Page>
  );
}
