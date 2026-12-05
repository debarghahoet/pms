// The pods' weekly scorecards after D10 (08 §A4.11): the pod manager enters each report's actuals (API-165, WI-LL-33)
// and the programme owner creates pods (API-166, WI-LL-34). Both are (proposal), first invitation. The schemas check
// shape only: the window (`WINDOW_CLOSED`), the finalised week (API-107 instead) and the metrics the programme defines
// are the guards'.
import { z } from 'zod';
import { Key } from '../config/common.ts';
import { METRIC_ACTUAL_SOURCE } from '../enums.ts';
import { BusinessDate, type Endpoint, Id, Instant, ReasonCode } from './http.ts';
import { OrgUnitName } from './refs.ts';

/**
 * An entered actual: a non-negative decimal with up to 3 places, because `metric_actual.values_json` keeps milli-units
 * (08 §10.2). Never a float (D74); 10 whole digits, as configuration's decimals.
 */
export const ActualDecimal = z.string().regex(/^\d{1,10}(\.\d{1,3})?$/);
/** One ad's week, which winner ads is counted from (M6, BR-43). */
export const AdActual = z.strictObject({ spend: ActualDecimal, revenue: ActualDecimal });

/**
 * API-165: a person-week's actuals, §10.2's unit. `values` holds the programme's imported metrics by key. Without
 * `ads`, the per-ad rows aren't entered yet; an empty list is a week without ads. 500 is the most ads the pods'
 * definition allows in a week (`ads_produced`'s range).
 */
export const MetricActualBody = z.strictObject({ values: z.record(Key, ActualDecimal), ads: z.array(AdActual).max(500).optional() });
export type MetricActualBody = z.infer<typeof MetricActualBody>;

/** The person-week's current `metric_actual` row; `seq` is its version, which `If-Match` names after the first save. */
export const MetricActual = z.strictObject({
  personId: Id,
  weekOn: BusinessDate, // the week's Monday (D8, proposal)
  seq: z.int().min(1),
  source: z.enum(METRIC_ACTUAL_SOURCE),
  values: z.record(Key, ActualDecimal),
  ads: z.array(AdActual).nullable(),
  correctionReasonCode: ReasonCode.nullable(), // set from seq 2 (API-107)
  createdAt: Instant,
});
export type MetricActual = z.infer<typeof MetricActual>;

/**
 * API-166: creates or renames a pod, an `org_unit` with `kind = 'pod'` and `source = 'app'` (D25, CFG-178). `parentId`
 * is the unit the pod sits under. Archiving needs no members on that date, which the guard checks.
 */
export const PodBody = z.strictObject({ name: OrgUnitName, parentId: Id, archived: z.boolean().optional() });
/** `version` is the `org_unit` row's, which `If-Match` names after creation. */
export const Pod = z.strictObject({ id: Id, name: OrgUnitName, parentId: Id, archived: z.boolean(), version: z.int().min(1) });
export type Pod = z.infer<typeof Pod>;

export const SCORECARD_ENDPOINTS = {
  'API-165': {
    id: 'API-165',
    method: 'PUT',
    path: '/api/v1/metric-actuals/:personId/:weekOn',
    params: z.strictObject({ personId: Id, weekOn: BusinessDate }),
    body: MetricActualBody,
    response: MetricActual,
    ifMatch: 'after_creation',
  },
  'API-166': {
    id: 'API-166',
    method: 'PUT',
    path: '/api/v1/pods/:podId',
    params: z.strictObject({ podId: Id }),
    body: PodBody,
    response: Pod,
    ifMatch: 'after_creation',
  },
} as const satisfies Record<string, Endpoint>;
