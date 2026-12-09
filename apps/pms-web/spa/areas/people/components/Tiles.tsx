import { cx, KpiStrip, KpiStripItem } from '@pms/ui';
import type { WsPeopleDepartment, WsPeopleRoster, WsPeopleState } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { countTone } from '../../../shared/status/kpiTone.ts';
import styles from './tiles.module.css';
import { PEOPLE } from '../copy.ts';
import { hrefWith, type PeopleSearch } from '../model.ts';

export interface TilesProps {
  /** Everyone, by state: undefined while it is read. */
  roster: WsPeopleRoster | undefined;
  departments: readonly WsPeopleDepartment[] | undefined;
  search: PeopleSearch;
  /** The read of the figures failed: dashes, in the same boxes, not bars that never end. */
  failed?: boolean;
}

/**
 * The figures above an administrator's lists: how many people are active (the total said once, here), how many are invited and
 * not yet in, how many departments there are and how many people have left. Only the invited figure takes a colour (waiting for
 * the person); the others count things with no good or bad meaning. Each opens the list behind it. `roster` and `departments` are
 * undefined while they load, and the tiles keep their boxes.
 */
export function Tiles({ roster, departments, search, failed = false }: TilesProps): ReactNode {
  const words = PEOPLE.admin.tiles;
  const counts = roster?.counts;
  const loading = counts === undefined && !failed;
  const link = (state: WsPeopleState): string => hrefWith(search, { view: 'admin', state, person: undefined, page: undefined, q: undefined, department: undefined });
  const largest = [...(departments ?? [])].sort((a, b) => b.peopleCount - a.peopleCount)[0];
  const count = (value: number | undefined): { value: number | string; countUp?: true } => (failed || value === undefined ? { value: failed ? '–' : 0 } : { value, countUp: true });
  return (
    <KpiStrip aria-label={words.label}>
      <KpiStripItem
        label={words.active.label}
        info={words.active.info}
        {...count(counts?.active)}
        {...(counts === undefined || counts.all === 0 ? {} : { unit: words.of(counts.all) })}
        loading={loading}
        helper=""
        href={link('active')}
        linkText={words.active.see}
      />
      <KpiStripItem
        label={words.invited.label}
        info={words.invited.info}
        {...count(counts?.invited)}
        tone={countTone('waiting', counts?.invited) ?? 'neutral'}
        loading={loading}
        helper={counts !== undefined && counts.invited === 0 ? words.invited.none : ''}
        href={link('invited')}
        linkText={words.invited.see}
      />
      <KpiStripItem
        label={words.departments.label}
        info={words.departments.info}
        value={departments?.length ?? 0}
        countUp
        loading={departments === undefined}
        helper={<span className={cx(styles.oneLine)}>{largest === undefined ? words.departments.none : words.departments.largest(largest.name, largest.peopleCount)}</span>}
        href={hrefWith({}, { view: 'departments' })}
        linkText={words.departments.see}
      />
      <KpiStripItem label={words.deactivated.label} info={words.deactivated.info} {...count(counts?.deactivated)} loading={loading} helper="" href={link('deactivated')} linkText={words.deactivated.see} />
    </KpiStrip>
  );
}
