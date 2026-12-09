// Staging's persona sign-in, as plain functions: how the list is grouped, and what a refused call means.
import { PERSONA_TEAMS, type Persona, PersonaRefusal, type PersonaTeam, type SignInOutcome } from '@pms/contracts/api';
import { ApiError } from '../../../apiClient.ts';
import { PERSONA_MESSAGES, TEAM_LABELS } from './copy.ts';

/** A field's error, found before the call (inline, D97), or the server's answer (`field: null`, the reserved line). */
export type Problem = { field: 'persona' | 'code' | null; text: string };

/** The picker's titled groups: the seed's areas in order, each with its personas, and none left empty. */
export interface PersonaGroup {
  id: PersonaTeam;
  title: string;
  personas: Persona[];
}

export function groupsOf(personas: readonly Persona[]): PersonaGroup[] {
  return PERSONA_TEAMS.map((team) => ({
    id: team,
    title: TEAM_LABELS[team],
    personas: personas.filter((persona) => persona.team === team),
  })).filter((group) => group.personas.length > 0);
}

/** Answers that send the person to an outcome page: the eligibility refusals, a pause and a lock (08 §A4.1a step 3). */
export function outcomeOf(error: unknown): SignInOutcome | null {
  if (!(error instanceof ApiError)) return null;
  if (error.kind === 'paused') return 'paused';
  if (error.kind === 'maintenance') return 'locked';
  const refusal = error.code === 'FORBIDDEN' ? PersonaRefusal.safeParse(error.details) : null;
  return refusal?.success ? refusal.data.outcome : null;
}

/** Why the list didn't load, in words. */
export function listMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'RATE_LIMITED') return PERSONA_MESSAGES.tooMany;
  if (error instanceof ApiError && error.code === 'NOT_FOUND') return PERSONA_MESSAGES.notHere; // guards 1 and 2
  return PERSONA_MESSAGES.listFailed;
}
