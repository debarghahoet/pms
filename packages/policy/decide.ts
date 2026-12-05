// `decide` for check-ins (08 §6.1, §6.2; 06 §5.4), WI-LL-09's rows for WI-LL-15. It answers who may act and through
// which view: H2, Self-exclusion (H3), the on-notice delegate (H11), the employment-period bound (AZ-34), each
// basis's cell narrowed by the programme (AZ-36), the draft rule (AZ-55 a), the delegation's covers_from and the
// author rules. When (the window, the record's state, the acknowledgement, the version) stays with each batch's
// guard (08 §5.4), so the two can't disagree about who, and the guard has the last word on when.
import type { Audience } from '@pms/contracts/config';
import type { RECORD_ENDPOINTS } from '@pms/contracts/api';
import { AppError } from '@pms/platform/errors';
import { type IsoDate, type IsoInstant, istDate } from '@pms/platform/time';
import { type Cell, contentCeiling, MATRIX, type Permit, type Row } from './matrix.ts';
import { type Basis, type CheckinFacts, type Decision, LEVELS, type Level, type Obligation, type Principal, type Rel } from './types.ts';

/** 08 §7.3's Policy column for API-010, API-012 and API-014 to API-020. */
export const CHECKIN_ACTIONS = [
  'action_item.own_status',
  'assignment.start',
  'record.read',
  'record.edit',
  'record.submit',
  'record.amend',
  'record.acknowledge',
] as const;
export type CheckinAction = (typeof CHECKIN_ACTIONS)[number];

type CheckinApi = keyof typeof RECORD_ENDPOINTS;

/** Each check-in endpoint's action (AZ-30). API-020 returns a version's content, so it needs the full view. */
export const CHECKIN_ENDPOINT_POLICY = {
  'API-010': { action: 'action_item.own_status' },
  'API-012': { action: 'assignment.start' },
  'API-014': { action: 'record.read' },
  'API-015': { action: 'record.edit' },
  'API-016': { action: 'record.edit' },
  'API-017': { action: 'record.submit' },
  'API-018': { action: 'record.amend' },
  'API-019': { action: 'record.acknowledge' },
  'API-020': { action: 'record.read', view: 'full' },
} as const satisfies Record<CheckinApi, { readonly action: CheckinAction; readonly view?: 'full' }>;

interface Need {
  readonly level: Level;
  readonly permit?: Permit;
  readonly writes: boolean;
  /** The resource the action is decided on. */
  readonly on: CheckinFacts['resource']['type'];
}

const NEEDS: Readonly<Record<CheckinAction, Need>> = {
  'action_item.own_status': { level: 'R', permit: 'own_status', writes: true, on: 'action_item' }, // 06 §12.1: Self, E own status
  'assignment.start': { level: 'E', writes: true, on: 'checkin_assignment' }, // B-03 adds the accountable person or active delegate
  'record.read': { level: 'M', writes: false, on: 'checkin' },
  'record.edit': { level: 'E', writes: true, on: 'checkin' }, // B-05, B-06: the author's draft
  'record.submit': { level: 'E', writes: true, on: 'checkin' }, // B-04
  'record.amend': { level: 'E', writes: true, on: 'checkin' }, // B-08: the author, or the delegator of a delegate's record
  'record.acknowledge': { level: 'C', permit: 'acknowledge', writes: true, on: 'checkin' }, // B-07: the subject
};

const RANK: Readonly<Record<Level, number>> = Object.fromEntries(LEVELS.map((l, i) => [l, i])) as Record<Level, number>;
const atLeast = (a: Level, b: Level) => RANK[a] >= RANK[b];
const lower = (a: Level, b: Level): Level => (RANK[a] <= RANK[b] ? a : b);

/** The order bases are reported in when they tie (06 §5.4): Self, relationships, then roles. */
const ORDER: readonly Basis[] = [
  'self',
  'primary_manager',
  'delegate',
  'assigned_reviewer',
  'department_head',
  'skip_level',
  'hr_admin',
  'hrbp',
  'programme_owner',
  'system_admin',
];
const RELS: readonly Rel[] = ['primary_manager', 'delegate', 'assigned_reviewer', 'department_head', 'skip_level'];
/** CFG-120's minimum: an absent list is read as narrowly as validation allows. */
const CORE: readonly Audience[] = ['self', 'primary_manager'];

/** Who may read a check-in's content under the programme's list, within 06 §7.1's ceiling (AZ-36, 08 §6.7). */
export function contentAudience(checkinContent: readonly Audience[] | undefined): Audience[] {
  const listed = checkinContent ?? CORE;
  return contentCeiling('checkin').filter((a) => listed.includes(a));
}

const deny = (code: 'FORBIDDEN' | 'MAINTENANCE' | 'READ_ONLY_MODE', reason: string): Decision => ({ effect: 'deny', code, reason });
const notFound = (reason: string): Decision => ({ effect: 'not_found', code: 'NOT_FOUND', reason });

/** The bases the principal holds over the resource's subject, before levels (06 §5.4 step 3, H3, H11, AZ-34). */
function basesOf(p: Principal, f: CheckinFacts, dated: IsoDate): Basis[] {
  const r = f.resource;
  const roles = new Set(p.roles.map((g) => g.role));
  // AZ-34: before the subject's current joining date, only an HR admin's metadata reaches (cases aren't built)
  if (f.currentPeriodFrom === null || dated < f.currentPeriodFrom) return p.personId !== r.subjectId && roles.has('hr_admin') ? ['hr_admin'] : [];
  if (p.personId === r.subjectId) return ['self']; // AZ-03: nothing else on one's own records
  const held: Basis[] = RELS.filter((rel) => f.rels.has(rel) && !(rel === 'delegate' && p.status === 'on_notice')); // H11
  for (const g of p.roles) {
    const inScope =
      g.role === 'hrbp'
        ? f.subjectDepartmentId !== null && (g.scope.departments ?? []).includes(f.subjectDepartmentId)
        : g.role === 'programme_owner'
          ? (g.scope.programmes ?? []).includes(r.programmeId)
          : true;
    if (inScope && !held.includes(g.role)) held.push(g.role);
  }
  return held;
}

/** One basis's level on this resource: its cell, narrowed (AZ-32: conditions only ever lower it). */
function levelOf(cell: Cell, p: Principal, f: CheckinFacts, audience: readonly Audience[], dated: IsoDate): Level {
  let level = cell.level;
  if (!atLeast(level, 'R')) return level;
  const narrowed =
    (cell.audience !== undefined && !audience.includes(cell.audience)) ||
    (cell.whileRatingWindow === true && f.reviewerWindowOpen !== true) ||
    (cell.fromCoversFrom === true && (f.delegationCoversFrom === null || dated < f.delegationCoversFrom));
  if (narrowed) level = 'M';
  // AZ-55 a: until a version is submitted, the content is its author's alone
  const r = f.resource;
  if (r.type === 'checkin' && r.currentSeq === 0 && p.personId !== r.authorId) level = lower(level, 'M');
  return level;
}

/** 08 §6.2 for one check-in action. `now` is the request's instant; the facts were read in the same batch. */
export function decide(p: Principal, action: CheckinAction, f: CheckinFacts, now: IsoInstant): Decision {
  const need = NEEDS[action];
  if (f.resource.type !== need.on) throw new AppError('INTERNAL', { reason: `policy_resource_mismatch:${action}` });
  // H2: no check-in action is a technical one, so a lock stops them all; read-only stops the writes
  if (p.mode === 'locked') return deny('MAINTENANCE', 'mode_locked');
  if (p.mode === 'read_only' && need.writes) return deny('READ_ONLY_MODE', 'mode_read_only');
  const r = f.resource;
  const row: Row = r.type === 'action_item' ? 'action_item' : 'checkin';
  const dated = r.type === 'checkin' ? r.recordOn : r.type === 'action_item' ? r.createdOn : istDate(now);
  const audience = contentAudience(r.checkinContent);
  const cells: Partial<Record<Basis, Cell>> = MATRIX[row];
  const scored = basesOf(p, f, dated).flatMap((b) => {
    const cell = cells[b];
    if (cell === undefined) return []; // deny by default (AZ-29)
    const level = levelOf(cell, p, f, audience, dated);
    return level === 'none' ? [] : [{ basis: b, level, permits: cell.permits ?? [] }];
  });
  if (scored.length === 0) return notFound('no_basis'); // no existence leak (AZ-38)

  const author = r.type === 'checkin' && p.personId === r.authorId;
  const who =
    action === 'record.edit' || action === 'record.submit'
      ? author
      : action === 'record.amend'
        ? author || (r.type === 'checkin' && r.delegatorId === p.personId)
        : true;
  const ok = scored
    .filter((s) => atLeast(s.level, need.level) && (need.permit === undefined || s.permits.includes(need.permit)))
    .sort((a, b) => RANK[b.level] - RANK[a.level] || ORDER.indexOf(a.basis) - ORDER.indexOf(b.basis));
  const chosen = ok[0];
  if (chosen === undefined) return deny('FORBIDDEN', 'insufficient'); // a basis, so existence isn't secret
  if (!who) return deny('FORBIDDEN', 'not_author');

  const view = atLeast(chosen.level, 'R') ? 'full' : 'metadata';
  const obligations: Obligation[] = [];
  if (action === 'record.read' && view === 'full') {
    const participant = chosen.basis === 'self' || chosen.basis === 'primary_manager' || author;
    obligations.push({ kind: 'audit_read', dedupe: participant ? 'participant_day' : 'per_request' });
  }
  // 06 §7.1: the concern flag is content; the draft and the carried items are the author's (AZ-55 a, T5)
  const redact = view === 'metadata' ? ['concernFlag'] : author ? [] : ['draft', 'carriedActionItems'];
  return { effect: 'allow', basis: chosen.basis, level: chosen.level, view, redact, obligations };
}

/** `decide` for one check-in endpoint: API-020's version is content, so a metadata-level reader is refused. */
export function decideCheckin(api: CheckinApi, p: Principal, f: CheckinFacts, now: IsoInstant): Decision {
  const entry: { readonly action: CheckinAction; readonly view?: 'full' } = CHECKIN_ENDPOINT_POLICY[api];
  const d = decide(p, entry.action, f, now);
  if (d.effect === 'allow' && entry.view === 'full' && d.view !== 'full') return deny('FORBIDDEN', 'content_needed');
  return d;
}
