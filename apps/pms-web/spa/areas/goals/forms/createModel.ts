// The new-goal form's rules, apart from the screen: what is wrong with each field, whether it may be sent, and the body
// that is sent. Pure, so each is checked without drawing the form.
import { WS_OKR_LIMITS, type WsOkrContext, type WsOkrCreateBody, type WsOkrLevel } from '@pms/contracts/api';
import type { PickedPerson } from '../../../shared/PersonPicker.tsx';
import { GOALS } from '../copy.ts';
import { overLimit } from './validation.ts';

export interface CreateValues {
  level: WsOkrLevel;
  title: string;
  description: string;
  /** The quarter the goal is in: the parent's when it has one. */
  period: string;
  unitId: string;
  owner: PickedPerson | null;
  /** The chosen parent's id, or `none`. */
  parent: string;
  weight: number | null;
}

export interface CreateErrors {
  title: string | undefined;
  description: string | undefined;
  department: string | undefined;
  owner: string | undefined;
  weight: string | undefined;
  parent: string | undefined;
}

/** The levels this person may create, from the form context; before it is read, only their own. */
export function allowedLevels(context: WsOkrContext | null): WsOkrLevel[] {
  const levels: WsOkrLevel[] = ['individual'];
  if (context?.can.department === true) levels.push('department');
  if (context?.can.company === true) levels.push('company');
  return levels;
}

/**
 * The department a new department goal starts on: the caller's own when they may set its goals, else the first they may.
 * An admin may set any, and still starts on their own when they have one. Empty before the context is read.
 */
export function defaultUnit(context: WsOkrContext | null): string {
  if (context === null) return '';
  const own = context.me.departmentId;
  return context.departments.find((unit) => unit.id === own)?.id ?? context.departments[0]?.id ?? '';
}

export interface CreateState {
  /** The person has tried to send: required fields now say so. */
  tried: boolean;
  /** What is still unassigned of the owner's 100%, or null when unknown. */
  left: number | null;
  /** The fields the server refused, from its answer. */
  refused: readonly string[];
}

export function createErrors(values: CreateValues, { tried, left, refused }: CreateState): CreateErrors {
  const { level, title, description, unitId, owner, weight } = values;
  return {
    title: (tried && title.trim() === '' ? GOALS.form.errors.title : undefined) ?? overLimit(title.trim(), WS_OKR_LIMITS.title),
    description: overLimit(description, WS_OKR_LIMITS.description),
    department: (tried && level === 'department' && unitId === '') || refused.includes('orgUnitId') ? GOALS.form.errors.department : undefined,
    owner: (tried && level === 'individual' && owner === null) || refused.includes('ownerPersonId') ? GOALS.form.errors.owner : undefined,
    weight: level === 'individual' && ((left !== null && (weight ?? 0) > left) || refused.includes('weight')) ? GOALS.form.errors.weight : undefined,
    parent: refused.includes('parentObjectiveId') ? GOALS.form.errors.parent : undefined,
  };
}

/** True when nothing the person can fix is wrong, so the goal may be sent. */
export function canSend(values: CreateValues, errors: CreateErrors): boolean {
  const { level, title, unitId, owner } = values;
  return !(title.trim() === '' || errors.title !== undefined || errors.description !== undefined || (level === 'department' && unitId === '') || (level === 'individual' && owner === null) || errors.weight !== undefined);
}

/** The body of the write. `ownerId` is who owns it, and `forSomeone` is true when that is not the person writing. */
export function createBody(values: CreateValues, ownerId: string, forSomeone: boolean): WsOkrCreateBody {
  const { level, period, title, description, unitId, parent, weight } = values;
  return {
    level,
    periodKey: period,
    title: title.trim(),
    ...(description.trim() === '' ? {} : { description }),
    ...(level === 'department' ? { orgUnitId: unitId } : {}),
    ...(level === 'individual' && forSomeone ? { ownerPersonId: ownerId } : {}),
    ...(parent === 'none' || level === 'company' ? {} : { parentObjectiveId: parent }),
    ...(level === 'individual' && (weight ?? 0) > 0 ? { weight: weight ?? 0 } : {}),
  };
}
