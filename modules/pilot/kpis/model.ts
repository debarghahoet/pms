// What a person's KPIs look like to the viewer: the rows, their monthly notes and per-period ratings, the sealed text opened, and what the
// viewer may do. Periods are decision P9, check-in cadences P12 (packages/contracts/api/pilot-periods.ts).
import {
  checkinSince,
  openRatingPeriods,
  PILOT_HISTORY_MONTHS,
  PILOT_HISTORY_RATINGS,
  PILOT_LEVELS,
  type PilotCheckin,
  type PilotKpi,
  type PilotKpiMonthNote,
  type PilotKpiRating,
  type PilotKpiView,
  type PilotLevel,
  type PilotPeriod,
  periodOf,
  type WsPerson,
} from '@pms/contracts/api';
import { type IsoInstant } from '@pms/platform/time';
import { notFound, openOrNull, peopleStmt, prepare, toPerson, type WsContext, wsRead } from '@pms/workspace';
import { type ContentKind, logContentRead } from '../read-log.ts';
import type { KpiAccess } from './access.ts';
import { monthMadeIn, monthsBefore, windowOn } from './months.ts';

/** Where a KPI's sealed description lives. */
export const descriptionAt = (kpiId: string) => ({ table: 'pilot_kpi', column: 'description_ct', rowId: kpiId }) as const;
/** Where a month's sealed note lives, and a period's sealed rating comment: bound to the KPI and the month or period. */
export const noteAt = (kpiId: string, month: string) => ({ table: 'pilot_kpi_month', column: 'self_ct', rowId: `${kpiId}:${month}` }) as const;
export const ratingAt = (kpiId: string, periodId: string) => ({ table: 'pilot_kpi_rating', column: 'comment_ct', rowId: `${kpiId}:${periodId}` }) as const;

/** The most KPIs one person holds; a create beyond it is refused. */
export const KPIS_PER_PERSON = 100;

/** The rating windows open today for a KPI: none once it is closed, and none for a period that ended before the KPI was made. */
export function ratingOpenFor(kpi: { state: string; period: PilotPeriod; created_at: IsoInstant | string }, today: string): string[] {
  if (kpi.state !== 'active') return [];
  const made = monthMadeIn(kpi.created_at);
  return openRatingPeriods(kpi.period, today).filter((id) => (periodOf(id)?.last ?? '') >= made);
}

interface KpiRow {
  readonly id: string;
  readonly title: string;
  readonly description_ct: string | null;
  readonly origin: 'assigned' | 'own';
  readonly state: 'active' | 'closed';
  readonly period: PilotPeriod;
  readonly checkin: PilotCheckin;
  readonly checkin_from: string | null;
  readonly created_by: string;
  readonly created_by_name: string;
  readonly created_at: IsoInstant;
  readonly closed_at: IsoInstant | null;
  readonly version: number;
  readonly has_entries: number;
}

interface NoteRow {
  readonly kpi_id: string;
  readonly month: string;
  readonly self_ct: string | null;
  readonly self_level: number | null;
  readonly self_at: IsoInstant | null;
}

interface RatingRow {
  readonly kpi_id: string;
  readonly period_id: string;
  readonly level: number;
  readonly comment_ct: string | null;
  readonly rated_by: string;
  readonly rated_by_name: string;
  readonly rated_at: IsoInstant;
}

export const LEVELS = PILOT_LEVELS.map((l) => ({ level: l.level, label: l.label }));

/** The default period and check-in cadence of a person's department: `monthly` where none is set (or they have no department). */
export const DEPARTMENT_DEFAULTS_SQL = `SELECT COALESCE(dp.period, 'monthly') AS period, COALESCE(dp.checkin, 'monthly') AS checkin
  FROM person p LEFT JOIN pilot_department_period dp ON dp.org_unit_id = p.department_id WHERE p.id = :p`;

/**
 * A person's KPIs as `access` lets the viewer see them. Five SELECTs as one query, then the sealed text opened: the description of each KPI,
 * and the note of each month and the comment of each rating in the history. A read beyond the person and their direct manager is logged
 * before it is answered (../read-log.ts).
 */
export async function buildView(ctx: WsContext, personId: string, access: KpiAccess): Promise<PilotKpiView> {
  const window = windowOn(ctx.today);
  const since = monthsBefore(window.current, PILOT_HISTORY_MONTHS - 1);
  const [people, defaults, kpis, notes, ratings] = await wsRead(ctx, [
    peopleStmt(ctx, [personId]),
    prepare(ctx.db, DEPARTMENT_DEFAULTS_SQL, { p: personId }),
    prepare(
      ctx.db,
      `SELECT k.id, k.title, k.description_ct, k.origin, k.state, k.period, k.checkin, k.checkin_from, k.created_by, c.display_name AS created_by_name, k.created_at, k.closed_at, k.version,
              (EXISTS (SELECT 1 FROM pilot_kpi_month e WHERE e.kpi_id = k.id) OR EXISTS (SELECT 1 FROM pilot_kpi_rating r WHERE r.kpi_id = k.id)) AS has_entries
         FROM pilot_kpi k JOIN person c ON c.id = k.created_by
        WHERE k.person_id = :p ORDER BY k.state, k.created_at, k.id LIMIT 200`,
      { p: personId },
    ),
    prepare(
      ctx.db,
      `SELECT m.kpi_id, m.month, m.self_ct, m.self_level, m.self_at
         FROM pilot_kpi_month m JOIN pilot_kpi k ON k.id = m.kpi_id
        WHERE k.person_id = :p AND m.month >= :since ORDER BY m.month DESC`,
      { p: personId, since },
    ),
    prepare(
      ctx.db,
      `SELECT r.kpi_id, r.period_id, r.level, r.comment_ct, r.rated_by, p.display_name AS rated_by_name, r.rated_at
         FROM pilot_kpi_rating r JOIN pilot_kpi k ON k.id = r.kpi_id JOIN person p ON p.id = r.rated_by
        WHERE k.person_id = :p ORDER BY r.period_id DESC LIMIT 400`,
      { p: personId },
    ),
  ]);
  const personRow = people?.[0];
  if (personRow === undefined) throw notFound('kpi_person_unknown');
  const person: WsPerson = toPerson(personRow);
  const defaultPeriod = (defaults?.[0]?.period as PilotPeriod | undefined) ?? 'monthly';
  const defaultCheckin = (defaults?.[0]?.checkin as PilotCheckin | undefined) ?? 'monthly';

  const group = <T extends { kpi_id: string }>(rows: readonly unknown[]): Map<string, T[]> => {
    const by = new Map<string, T[]>();
    for (const row of rows as T[]) by.set(row.kpi_id, [...(by.get(row.kpi_id) ?? []), row]);
    return by;
  };
  const notesOf = group<NoteRow>(notes ?? []);
  const ratingsOf = group<RatingRow>(ratings ?? []);

  const build = async (row: KpiRow): Promise<PilotKpi> => {
    const canEdit = row.origin === 'assigned' ? access.direct : access.self;
    const monthly: PilotKpiMonthNote[] = await Promise.all(
      (notesOf.get(row.id) ?? [])
        .filter((m) => m.self_ct !== null && m.self_at !== null)
        .map(async (m) => ({
          month: m.month,
          comment: (await openOrNull(ctx, m.self_ct, noteAt(m.kpi_id, m.month))) ?? '',
          at: m.self_at as IsoInstant,
        })),
    );
    const rated: PilotKpiRating[] = await Promise.all(
      (ratingsOf.get(row.id) ?? []).slice(0, PILOT_HISTORY_RATINGS).map(async (r) => ({
        periodId: r.period_id,
        level: r.level as PilotLevel,
        comment: (await openOrNull(ctx, r.comment_ct, ratingAt(r.kpi_id, r.period_id))) ?? '',
        by: { id: r.rated_by, displayName: r.rated_by_name },
        at: r.rated_at,
      })),
    );
    return {
      id: row.id,
      title: row.title,
      description: (await openOrNull(ctx, row.description_ct, descriptionAt(row.id))) ?? '',
      origin: row.origin,
      state: row.state,
      period: row.period,
      checkin: row.checkin,
      checkinFrom: checkinSince(monthMadeIn(row.created_at), row.checkin_from),
      createdBy: { id: row.created_by, displayName: row.created_by_name },
      createdAt: row.created_at,
      closedAt: row.closed_at,
      version: row.version,
      canEdit,
      canDelete: canEdit && row.has_entries === 0,
      notes: monthly,
      ratings: rated,
      ratingOpen: ratingOpenFor(row, ctx.today),
    };
  };

  const all = await Promise.all(((kpis ?? []) as unknown as KpiRow[]).map(build));
  const written: ContentKind[] = [];
  if (all.some((k) => k.description !== '')) written.push('pilot_kpi_description');
  if (all.some((k) => k.notes.some((n) => n.comment !== ''))) written.push('pilot_kpi_note');
  if (all.some((k) => k.ratings.some((r) => r.comment !== ''))) written.push('pilot_kpi_rating');
  await logContentRead(ctx, personId, access, written);
  return {
    person,
    window,
    levels: LEVELS,
    today: ctx.today,
    defaultPeriod,
    defaultCheckin,
    isSelf: access.self,
    canAssign: access.direct,
    canRate: access.direct,
    assigned: all.filter((k) => k.origin === 'assigned'),
    own: all.filter((k) => k.origin === 'own'),
  };
}

/** A KPI row, for the writes. */
export interface KpiHead {
  readonly id: string;
  readonly person_id: string;
  readonly origin: 'assigned' | 'own';
  readonly state: 'active' | 'closed';
  readonly period: PilotPeriod;
  readonly checkin: PilotCheckin;
  readonly title: string;
  readonly description_ct: string | null;
  readonly created_at: IsoInstant;
  readonly version: number;
}
