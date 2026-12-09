import type { WsPeopleDepartment, WsPeopleRoster, WsPeopleState } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { PEOPLE } from '../copy.ts';
import { hrefWith, type PeopleSearch } from '../model.ts';

export interface TilesProps {
  /** Everyone, by state: undefined while it is read. */
  roster: WsPeopleRoster | undefined;
  departments: readonly WsPeopleDepartment[] | undefined;
  search: PeopleSearch;
}

/**
 * The figures above an administrator's views: how many people are active, how many invited and not yet in, how many
 * departments there are and how many people have left. Each opens the list behind it. `roster` and `departments` are
 * undefined while they load, and the tiles keep their boxes.
 */
export function Tiles({ roster, departments, search }: TilesProps): ReactNode {
  const words = PEOPLE.admin.tiles;
  const counts = roster?.counts;
  const loading = counts === undefined;
  const all = counts?.all ?? 0;
  const link = (state: WsPeopleState): string => hrefWith(search, { view: 'admin', state, person: undefined, page: undefined, q: undefined, department: undefined });
  const largest = [...(departments ?? [])].sort((a, b) => b.peopleCount - a.peopleCount)[0];
  const unit = loading ? '' : words.of(all);
  return (
    <CardGrid columns={4} dense>
      <Kpi
        label={words.active.label}
        value={counts?.active ?? 0}
        unit={unit}
        tone={counts !== undefined && counts.active > 0 ? 'positive' : 'neutral'}
        loading={loading}
        meter={{ value: all === 0 ? 0 : ((counts?.active ?? 0) / all) * 100, label: words.active.label, tone: 'positive' }}
        helper={words.active.helper(all === 0 ? 0 : Math.round(((counts?.active ?? 0) / all) * 100))}
        href={link('active')}
        linkText={words.active.see}
      />
      <Kpi
        label={words.invited.label}
        value={counts?.invited ?? 0}
        unit={unit}
        tone={counts !== undefined && counts.invited > 0 ? 'warning' : 'neutral'}
        loading={loading}
        helper={counts !== undefined && counts.invited === 0 ? words.invited.none : words.invited.helper}
        href={link('invited')}
        linkText={words.invited.see}
      />
      <Kpi
        label={words.departments.label}
        value={departments?.length ?? 0}
        loading={departments === undefined}
        helper={largest === undefined ? words.departments.none : words.departments.largest(largest.name, largest.peopleCount)}
        href={hrefWith({}, { view: 'departments' })}
        linkText={words.departments.see}
      />
      <Kpi
        label={words.deactivated.label}
        value={counts?.deactivated ?? 0}
        unit={unit}
        loading={loading}
        helper={words.deactivated.helper}
        href={link('deactivated')}
        linkText={words.deactivated.see}
      />
    </CardGrid>
  );
}
