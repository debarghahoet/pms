import { describe, expect, it } from 'vitest';
import { isWorkEthicsKpi, ProfileKpi, WORK_ETHICS_KPI } from './scoring.ts';

/** The shape of a KPI scorer (modules/scoring kpiScore): the rating's weight, or a metric's band mapping. */
function scored(kpi: ProfileKpi): { weight: number } | { bands: string } {
  if (isWorkEthicsKpi(kpi)) return { weight: kpi.weight };
  const bands: string = kpi.bands; // compiles only if the guard narrows the other branch to a metric KPI
  return { bands };
}

describe('isWorkEthicsKpi (08 §5.6, M7)', () => {
  it('tells the work-ethics entry from a metric KPI', () => {
    const metric = ProfileKpi.parse({ metric: 'roas', weight: 80, bands: 'achievement_points' });
    expect(isWorkEthicsKpi(metric)).toBe(false);
    expect(scored(metric)).toEqual({ bands: 'achievement_points' });
    const rating = ProfileKpi.parse({ metric: WORK_ETHICS_KPI, weight: 20, bands: 'achievement_points' });
    expect(isWorkEthicsKpi(rating)).toBe(true);
    expect(scored(rating)).toEqual({ weight: 20 });
  });
});
