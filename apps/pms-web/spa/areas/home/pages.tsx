// Home's chunk: the dashboard. It reads API-330 (and, beside it, the check-in tasks of API-007) in its route's loader, so
// the page renders once, with its data. Top to bottom: what needs the person (rule 1), the getting-started list while it
// has something to teach, then the period's figures and cards. The period is in the address (rule 12). Every figure is a
// link to the records behind it (rule 11).
import { Button, Card, Delta } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { CardGrid, Page, PageEmpty, PageError, Section } from '../../shared/layout.tsx';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { GoalsCard, OneOnOnesCard, ReviewCard, SetupCard, TargetsCard, TeamCard } from './cards.tsx';
import { GettingStarted, useChecklistVisibility } from './checklist.tsx';
import { HOME_PAGE } from './copy.ts';
import styles from './home.module.css';
import { type AttentionRow, attentionHref, dueText, firstName, hiddenLists, periodOf, primaryOf, taskRow, visibleLists, whenText } from './model.ts';
import { AttentionItem, Figure } from './parts.tsx';
import { PeriodTabs } from './tabs.tsx';

const homeApi = getRouteApi('/signed-in/home');
const H = HOME_PAGE;

/** How many attention rows show before "Show all": the figures below them stay on the first screen. */
const ATTENTION_FIRST = 4;

const dueFor = (item: { kind: string; dueOn: string | null }, today: string): string | null => {
  if (item.dueOn === null || item.kind === 'target_behind') return null;
  return item.kind === 'meeting_soon' ? whenText(item.dueOn, today, null) : dueText(item.dueOn, today);
};

export function HomePage(): ReactNode {
  const { home, tasks } = homeApi.useLoaderData();
  const search = homeApi.useSearch();
  const navigate = useNavigate();
  const viewOnly = useViewOnly();
  const visibility = useChecklistVisibility();
  const [showAll, setShowAll] = useState(false);
  const data = home.data;

  if (data === null) {
    return (
      <Page title={H.title}>
        <PageError>{H.failed}</PageError>
      </Page>
    );
  }

  const { today, goals, targets, oneOnOnes, feedback, review, team, setup, period } = data;
  const vs = H.period.vs[period.key];
  const go = (href: string) => () => void navigate({ href });

  // what needs the person: the workspace's items and the check-in tasks, the overdue first, at most a dozen
  const rows: AttentionRow[] = [
    ...data.attention.map((item) => ({
      key: `${item.kind}:${item.id ?? 'group'}`,
      kind: item.kind,
      href: attentionHref(item),
      title: H.attention.heading(item),
      detail: H.attention.detail(item),
      due: dueFor(item, today),
      overdue: item.dueOn !== null && item.dueOn < today && item.kind !== 'meeting_soon',
    })),
    ...tasks.map((task) => taskRow(task, today)),
  ];
  const attention = [...rows.filter((row) => row.overdue), ...rows.filter((row) => !row.overdue)].slice(0, 12);

  const lists = visibleLists(data.checklists).filter((list) => !visibility.hidden.has(list.audience));
  const hidden = hiddenLists(data.checklists).concat(visibleLists(data.checklists).filter((list) => visibility.hidden.has(list.audience)));
  const primary = primaryOf(data);
  const primaryLabel = viewOnly ? H.primary.openGoals : H.primary[primary.action];

  return (
    <Page
      title={H.title}
      meta={`${H.greeting[data.greeting](firstName(data.me.displayName))} ${H.tagline}`}
      actions={
        <Button variant="primary" data-tour="home.primary" onPress={go(viewOnly ? '/goals' : primary.href)}>
          {primaryLabel}
        </Button>
      }
    >
      {home.outOfDate ? <PageError variant="warning" /> : null}

      <Section
        tour="home.list"
        title={H.attention.title}
        note={H.attention.note}
        {...(attention.length <= ATTENTION_FIRST
          ? {}
          : {
              action: (
                <Button variant="quiet" aria-expanded={showAll} onPress={() => setShowAll(!showAll)}>
                  {showAll ? H.attention.showFewer : H.attention.showAll(attention.length)}
                </Button>
              ),
            })}
      >
        {attention.length === 0 ? (
          <PageEmpty
            level={3}
            title={H.attention.empty.title}
            reserveRows={4}
            action={<Button onPress={go('/goals?view=mine')}>{H.attention.empty.action}</Button>}
          >
            {H.attention.empty.body}
          </PageEmpty>
        ) : (
          <Card padding="sm" className="motion-rise">
            <ul className={styles.rows} role="list">
              {(showAll ? attention : attention.slice(0, ATTENTION_FIRST)).map((row, index) => (
                <AttentionItem key={row.key} row={row} index={index} />
              ))}
            </ul>
          </Card>
        )}
      </Section>

      {lists.length === 0 ? null : <GettingStarted lists={lists} onHide={(audience) => visibility.set(audience, true)} />}

      <div data-tour="home.views">
        <PeriodTabs period={periodOf(search)}>
          <div className={styles.panel}>
            <CardGrid columns={4} dense>
              <Figure
                label={H.tiles.progress}
                value={goals.averageProgress}
                unit="%"
                trend={goals.trend}
                trendLabel={H.tiles.sparkline(H.tiles.progress)}
                href="/goals?view=mine"
                linkText={H.tiles.viewGoals}
                helper={goals.progressChange === null ? H.period.noEarlier : <Delta value={goals.progressChange} unit={H.period.points} period={vs} />}
              />
              <Figure
                label={H.tiles.atRisk}
                value={goals.atRisk + goals.offTrack}
                unit={H.tiles.ofTotal(goals.total)}
                tone={goals.atRisk + goals.offTrack > 0 ? 'warning' : 'neutral'}
                href="/goals?view=mine"
                linkText={H.tiles.viewGoals}
                helper={H.period.noEarlier}
              />
              <Figure
                label={H.tiles.achievement}
                value={targets.averageAchievement}
                unit="%"
                trend={targets.trend}
                trendLabel={H.tiles.sparkline(H.tiles.achievement)}
                href="/targets"
                linkText={H.tiles.viewTargets}
                helper={targets.achievementChange === null ? H.period.noEarlier : <Delta value={targets.achievementChange} unit={H.period.points} period={vs} />}
              />
              <Figure
                label={H.tiles.behind}
                value={targets.behind}
                unit={H.tiles.ofTotal(targets.total)}
                tone={targets.behind > 0 ? 'warning' : 'neutral'}
                href="/targets?pace=behind"
                linkText={H.tiles.viewBehind}
                helper={
                  targets.previousBehind === null ? H.period.noEarlier : <Delta value={targets.behind - targets.previousBehind} goodDirection="down" period={vs} />
                }
              />
            </CardGrid>

            <div className={styles.pair}>
              <GoalsCard data={goals} period={period.key} today={today} viewOnly={viewOnly} />
              <TargetsCard data={targets} period={period.key} today={today} viewOnly={viewOnly} />
            </div>

            <div className={styles.pair}>
              <OneOnOnesCard data={oneOnOnes} period={period.key} today={today} viewOnly={viewOnly} />
              <ReviewCard data={review} isAdmin={data.isAdmin} viewOnly={viewOnly} today={today} />
            </div>

            <Section title={H.feedback.title} note={H.feedback.note}>
              <CardGrid columns={4} dense>
                <Figure
                  label={H.feedback.requested}
                  value={feedback.requested}
                  helper={<Delta value={feedback.requested - feedback.previousRequested} goodDirection="none" period={vs} />}
                  // a manager's requests are mostly about their reports (the Requested tab, which only they have); anyone
                  // else's are about themself, which the About me tab lists
                  href={data.isManager ? '/feedback?tab=requested' : '/feedback?tab=about'}
                  linkText={H.tiles.viewFeedback}
                />
                <Figure
                  label={H.feedback.toGive}
                  value={feedback.toGive}
                  tone={feedback.toGive > 0 ? 'warning' : 'neutral'}
                  helper={H.feedback.waiting}
                  href="/feedback?tab=give"
                  linkText={H.tiles.viewFeedback}
                />
                <Figure
                  label={H.feedback.received}
                  value={feedback.received}
                  helper={<Delta value={feedback.received - feedback.previousReceived} goodDirection="none" period={vs} />}
                  href="/feedback?tab=about"
                  linkText={H.tiles.viewFeedback}
                />
                <Figure
                  label={H.feedback.given}
                  value={feedback.given}
                  helper={
                    feedback.given === null || feedback.previousGiven === null ? (
                      H.feedback.hidden
                    ) : (
                      <Delta value={feedback.given - feedback.previousGiven} goodDirection="none" period={vs} />
                    )
                  }
                  href="/feedback?tab=given"
                  linkText={H.tiles.viewFeedback}
                />
              </CardGrid>
            </Section>

            {team === null && setup === null ? null : (
              <div className={styles.pair}>
                {team === null ? null : <TeamCard data={team} period={period.key} today={today} viewOnly={viewOnly} />}
                {setup === null ? null : <SetupCard data={setup} />}
              </div>
            )}
          </div>
        </PeriodTabs>
      </div>

      {hidden.length === 0 || lists.length > 0 ? null : (
        <div className={styles.quiet}>
          <span>{H.gettingStarted.hidden}</span>
          <Button variant="quiet" {...viewOnlyProps(viewOnly)} onPress={() => hidden.forEach((list) => visibility.set(list.audience, false))}>
            {H.gettingStarted.show}
          </Button>
        </div>
      )}
    </Page>
  );
}
