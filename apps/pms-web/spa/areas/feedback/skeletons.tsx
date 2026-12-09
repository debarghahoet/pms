// The other pages' pending states: each page's header and a busy body of the boxes the loaded page has (a title row,
// two lines of text and the form's or the chart's blocks), so the page lands where it stood.
import { Card, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid, Page, type PageWidth, SkeletonCards } from '../../shared/layout.tsx';

export function PagePending({ title, width }: { title: string; width: PageWidth }): ReactNode {
  return (
    <Page title={title} width={width} busy>
      {width === 'wide' ? (
        <>
          <CardGrid columns={3} dense>
            <Card>
              <SkeletonBar width="60%" />
            </Card>
            <Card>
              <SkeletonBar width="50%" />
            </Card>
            <Card>
              <SkeletonBar width="40%" />
            </Card>
          </CardGrid>
          <SkeletonCards count={2} columns={2} />
        </>
      ) : (
        <SkeletonCards count={3} columns={2} />
      )}
    </Page>
  );
}
