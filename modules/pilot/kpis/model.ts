// What a person's KPIs look like to the viewer: the rows, their months, the sealed text opened, and what the viewer may do.
import { PILOT_HISTORY_MONTHS, PILOT_LEVELS, type PilotKpi, type PilotKpiMonthEntry, type PilotKpiView, type PilotLevel, type WsPerson } from '@pms/contracts/api';
import { type IsoInstant } from '@pms/platform/time';
import { notFound, openOrNull, peopleStmt, prepare, toPerson, type WsContext, wsRead } from '@pms/workspace';
import type { KpiAccess } from './access.ts';
import { monthsBefore, windowOn } from './months.ts';

/** Where a KPI's sealed description lives. */
export const descriptionAt = (kpiId: string) => ({ table: 'pilot_kpi', column: 'description_ct', rowId: kpiId }) as const;
/** Where a month's sealed note (`self_ct`) and rating comment (`manager_ct`) live: bound to the KPI and the month. */
export const noteAt = (kpiId: string, month: string) => ({ table: 'pilot_kpi_month', column: 'self_ct', rowId: `${kpiId}:${month}` }) as const;
export const ratingAt = (kpiId: string, month: string) => ({ table: 'pilot_kpi_month', column: 'manager_ct', rowId: `${kpiId}:${month}` }) as const;

/** The most KPIs one person holds; a create beyond it is refused. */
export const KPIS_PER_PERSON = 100;

interface KpiRow {
  readonly id: string;
  readonly title: string;
  readonly description_ct: string | null;
  readonly origin: 'assigned' | 'own';
  readonly state: 'active' | 'closed';
  readonly created_by: string;
  readonly created_by_name: string;
  readonly created_at: IsoInstant;
  readonly closed_at: IsoInstant | null;
  readonly version: number;
  readonly has_entries: number;
}

interface MonthRow {
  readonly kpi_id: string;
  readonly month: string;
  readonly self_ct: string | null;
  readonly self_level: number | null;
  readonly self_at: IsoInstant | null;
  readonly manager_level: number | null;
  readonly manager_ct: string | null;
  readonly manager_by: string | null;
  readonly manager_by_name: string | null;
  readonly manager_at: IsoInstant | null;
}

export const LEVELS = PILOT_LEVELS.map((l) => ({ level: l.level, label: l.label }));

/**
 * A person's KPIs as `access` lets the viewer see them. Three SELECTs as one query, then the sealed text opened: the description of each
 * KPI, and the note and the rating's comment of each month in the last twelve.
 */
export async function buildView(ctx: WsContext, personId: string, access: KpiAccess): Promise<PilotKpiView> {
  const window = windowOn(ctx.today);
  const since = monthsBefore(window.current, PILOT_HISTORY_MONTHS - 1);
  const [people, kpis, months] = await wsRead(ctx, [
    peopleStmt(ctx, [personId]),
    prepare(
      ctx.db,
      `SELECT k.id, k.title, k.description_ct, k.origin, k.state, k.created_by, c.display_name AS created_by_name, k.created_at, k.closed_at, k.version,
              EXISTS (SELECT 1 FROM pilot_kpi_month e WHERE e.kpi_id = k.id) AS has_entries
         FROM pilot_kpi k JOIN person c ON c.id = k.created_by
        WHERE k.person_id = :p ORDER BY k.state, k.created_at, k.id LIMIT 200`,
      { p: personId },
    ),
    prepare(
      ctx.db,
      `SELECT m.kpi_id, m.month, m.self_ct, m.self_level, m.self_at, m.manager_level, m.manager_ct, m.manager_by, r.display_name AS manager_by_name, m.manager_at
         FROM pilot_kpi_month m JOIN pilot_kpi k ON k.id = m.kpi_id LEFT JOIN person r ON r.id = m.manager_by
        WHERE k.person_id = :p AND m.month >= :since ORDER BY m.month DESC`,
      { p: personId, since },
    ),
  ]);
  const personRow = people?.[0];
  if (personRow === undefined) throw notFound('kpi_person_unknown');
  const person: WsPerson = toPerson(personRow);

  const monthRows = (months ?? []) as unknown as MonthRow[];
  const byKpi = new Map<string, MonthRow[]>();
  for (const m of monthRows) byKpi.set(m.kpi_id, [...(byKpi.get(m.kpi_id) ?? []), m]);

  const build = async (row: KpiRow): Promise<PilotKpi> => {
    const canEdit = row.origin === 'assigned' ? access.direct : access.self;
    const entries: PilotKpiMonthEntry[] = await Promise.all(
      (byKpi.get(row.id) ?? []).map(async (m) => ({
        month: m.month,
        note:
          m.self_ct === null || m.self_level === null || m.self_at === null
            ? null
            : { comment: await openNote(ctx, m), level: m.self_level as PilotLevel, at: m.self_at },
        rating:
          m.manager_level === null || m.manager_by === null || m.manager_by_name === null || m.manager_at === null
            ? null
            : { level: m.manager_level as PilotLevel, comment: (await openOrNull(ctx, m.manager_ct, ratingAt(m.kpi_id, m.month))) ?? '', by: { id: m.manager_by, displayName: m.manager_by_name }, at: m.manager_at },
      })),
    );
    return {
      id: row.id,
      title: row.title,
      description: (await openOrNull(ctx, row.description_ct, descriptionAt(row.id))) ?? '',
      origin: row.origin,
      state: row.state,
      createdBy: { id: row.created_by, displayName: row.created_by_name },
      createdAt: row.created_at,
      closedAt: row.closed_at,
      version: row.version,
      canEdit,
      canDelete: canEdit && row.has_entries === 0,
      months: entries,
    };
  };

  const all = await Promise.all(((kpis ?? []) as unknown as KpiRow[]).map(build));
  return {
    person,
    window,
    levels: LEVELS,
    isSelf: access.self,
    canAssign: access.direct,
    canRate: access.direct,
    assigned: all.filter((k) => k.origin === 'assigned'),
    own: all.filter((k) => k.origin === 'own'),
  };
}

async function openNote(ctx: WsContext, m: MonthRow): Promise<string> {
  return (await openOrNull(ctx, m.self_ct, noteAt(m.kpi_id, m.month))) ?? '';
}

/** A KPI row, for the writes. */
export interface KpiHead {
  readonly id: string;
  readonly person_id: string;
  readonly origin: 'assigned' | 'own';
  readonly state: 'active' | 'closed';
  readonly title: string;
  readonly description_ct: string | null;
  readonly created_at: IsoInstant;
  readonly version: number;
}
