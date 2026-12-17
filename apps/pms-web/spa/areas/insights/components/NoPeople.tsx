// The empty states of the page, each the kit's EmptyCard: the card's own header and its row's height, one muted line and at most one
// quiet button. Only the page's own navigation is passed in, so these draw and do not decide.
import { EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../copy.ts';
import { PEOPLE_COLUMN_SPECS } from './people/columnSpecs.ts';

/** Nothing to measure yet: the figures stay, and this card says what makes them appear. */
export function EmptyInsights({ everyone, action }: { everyone: boolean; action: { label: string; onPress: () => void } }): ReactNode {
  return <EmptyCard heading={INSIGHTS.tabs.overview} info={INSIGHTS.activity.info} icon="line-chart" kind="area" message={INSIGHTS.empty.message(everyone)} action={action} />;
}

/** A department with nobody in it (a stale link, or one outside a manager's reach): the way out is every department. */
export function NoneInDepartment({ onShowAll }: { onShowAll: () => void }): ReactNode {
  return <EmptyCard heading={INSIGHTS.people.cardTitle} info={INSIGHTS.people.info} icon="chart" kind="table" columns={PEOPLE_COLUMN_SPECS} message={INSIGHTS.people.none.message} action={{ label: INSIGHTS.people.none.action, onPress: onShowAll }} />;
}

/** Nobody yet: an admin may add the first people; while viewing as someone nothing can be added, so no action is offered. */
export function NoPeopleYet({ onAdd }: { onAdd: (() => void) | undefined }): ReactNode {
  return <EmptyCard heading={INSIGHTS.people.cardTitle} info={INSIGHTS.people.info} icon="chart" kind="table" columns={PEOPLE_COLUMN_SPECS} message={INSIGHTS.people.none.addMessage} {...(onAdd === undefined ? {} : { action: { label: INSIGHTS.people.none.add, onPress: onAdd } })} />;
}

/** A search that matches no one: the way out is to clear it. */
export function NoSearchMatch({ onClear }: { onClear: () => void }): ReactNode {
  return <EmptyCard heading={INSIGHTS.people.cardTitle} info={INSIGHTS.people.info} icon="chart" kind="table" columns={PEOPLE_COLUMN_SPECS} message={INSIGHTS.people.none.noMatch} action={{ label: INSIGHTS.people.none.clear, onPress: onClear }} />;
}
