import { cx, KpiStrip } from '@pms/ui';
import type { WsPeopleDepartment, WsPeopleRoster, WsPeopleState } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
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
  return (
    <KpiStrip aria-label={words.label}>
      <Kpi
        label={words.active.label}
        value={failed ? null : (counts?.active ?? 0)}
        {...(counts === undefined ? {} : { unit: words.of(counts.all) })}
        loading={loading}
        helper={words.active.helper}
        href={link('active')}
        linkText={words.active.see}
      />
      <Kpi
        label={words.invited.label}
        value={failed ? null : (counts?.invited ?? 0)}
        tone={countTone('waiting', counts?.invited)}
        loading={loading}
        helper={counts !== undefined && counts.invited === 0 ? words.invited.none : words.invited.helper}
        href={link('invited')}
        linkText={words.invited.see}
      />
      <Kpi
        label={words.departments.label}
        value={departments?.length ?? 0}
        loading={departments === undefined}
        helper={<span className={cx(styles.oneLine)}>{largest === undefined ? words.departments.none : words.departments.largest(largest.name, largest.peopleCount)}</span>}
        href={hrefWith({}, { view: 'departments' })}
        linkText={words.departments.see}
      />
      <Kpi label={words.deactivated.label} value={failed ? null : (counts?.deactivated ?? 0)} loading={loading} helper={words.deactivated.helper} href={link('deactivated')} linkText={words.deactivated.see} />
    </KpiStrip>
  );
}
