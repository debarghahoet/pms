// The routes' pending states, all in the eager bundle: the main page's own frame with bars where its data will be, and
// for each of the other pages its header over a busy body of the boxes the loaded page has (a title row, two lines of
// text and the chart's or the form's blocks), so the page lands where it stood. Each is a named component: the router
// renders it, and a component is never called as a function.
import { Card, DataTable, type DataTableColumn, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Page, SkeletonAction } from '../../shared/layout.tsx';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { FEEDBACK } from './copy.ts';
import { FeedbackFrame } from './list/FeedbackFrame.tsx';
import { PanelSkeleton } from './list/PanelSkeleton.tsx';

export function FeedbackPending(): ReactNode {
  return <FeedbackFrame figures={null} panel={(tab) => <PanelSkeleton tab={tab} />} />;
}

export function ResultsPending(): ReactNode {
  // the cards the loaded page leads with (the ratings, then the responses or comments); its figures come after them and are drawn with the data
  return (
    <Page title={FEEDBACK.results.titleLoading} purpose={FEEDBACK.results.purpose} width="wide" busy>
      <Dash>
        {[0, 1].map((row) => (
          <DashRow key={row} height="chart" columns="1">
            <Card as="section" fixed padding="sm">
              <SkeletonBar width={row === 0 ? '60%' : '50%'} />
            </Card>
          </DashRow>
        ))}
      </Dash>
    </Page>
  );
}

// the loaded table's columns (settings/QuestionsForm.tsx), as cells of nothing
const S = FEEDBACK.settings;
const SETTINGS_COLUMNS: DataTableColumn<never>[] = [
  { id: 'text', header: S.text, cell: () => null },
  { id: 'kind', header: S.kind, width: '24%', cell: () => null },
  { id: 'required', header: S.requiredHeader, width: '16%', cell: () => null },
  { id: 'menu', header: S.actions, hideHeader: true, align: 'end', width: '8%', cell: () => null },
];

export function SettingsPending(): ReactNode {
  return (
    <Page
      title={FEEDBACK.settings.title}
      purpose={FEEDBACK.settings.purpose}
      width="wide"
      back={{ href: '/feedback', label: FEEDBACK.settings.back }}
      busy
      actions={<SkeletonAction>{FEEDBACK.settings.save}</SkeletonAction>}
    >
      <Dash>
        <DashRow height="chart" columns="1">
          <Card as="section" fixed padding="sm" icon="settings" heading={FEEDBACK.settings.card}>
            <DataTable flush truncate loading caption={FEEDBACK.settings.card} density="regular" columns={SETTINGS_COLUMNS} rows={[]} rowKey={() => ''} />
          </Card>
        </DashRow>
      </Dash>
    </Page>
  );
}
