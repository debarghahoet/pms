// The admin's page for the default questions every new request copies. Anyone else is told who can change them; under
// view-as it is read-only. Admin-only, so it is its own chunk and nobody else downloads it.
import { Button, InlineMessage } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageEmpty, PageError } from '../../../shared/layout.tsx';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { useFeedbackRoles } from '../common/useFeedbackRoles.ts';
import { FEEDBACK } from '../copy.ts';
import { QuestionsForm } from './QuestionsForm.tsx';

const settingsApi = getRouteApi('/signed-in/feedback/settings');

export function SettingsPage(): ReactNode {
  const { data, outOfDate } = settingsApi.useLoaderData();
  const { admin } = useFeedbackRoles();
  const viewOnly = useViewOnly();
  const navigate = useNavigate();
  const back = { href: '/feedback', label: FEEDBACK.settings.back };
  const toList = () => void navigate({ to: '/feedback' });

  if (!admin) {
    return (
      <Page title={FEEDBACK.settings.title} width="measure" back={back}>
        <PageEmpty
          title={FEEDBACK.settings.adminOnly.title}
          action={
            <Button variant="primary" onPress={toList}>
              {FEEDBACK.settings.adminOnly.action}
            </Button>
          }
        >
          {FEEDBACK.settings.adminOnly.body}
        </PageEmpty>
      </Page>
    );
  }
  if (data === null) {
    return (
      <Page title={FEEDBACK.settings.title} width="measure" back={back}>
        <PageError>{FEEDBACK.settings.failed}</PageError>
      </Page>
    );
  }
  if (viewOnly) {
    return (
      <Page title={FEEDBACK.settings.title} width="measure" back={back} meta={FEEDBACK.settings.visibleTo}>
        {outOfDate ? <PageError variant="warning" /> : null}
        <InlineMessage variant="info">{FEEDBACK.viewOnly}</InlineMessage>
      </Page>
    );
  }
  return <QuestionsForm initial={data.questions} back={back} banner={outOfDate ? <PageError variant="warning" /> : null} />;
}
