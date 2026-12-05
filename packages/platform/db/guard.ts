// Guards (08 §5.0 row 1, §3.3, LL-01). `batch_guard` never holds a row: its CHECK (code IS NULL),
// named `guard_failed`, refuses any insert. A guard inserts its code only when the precondition
// returns no row, so a failed precondition aborts the whole batch and names the guard.
import { AppError } from '../errors/index.ts';
import { prepare, type SqlParams } from './sql.ts';

/** A guard's name in lower snake case, e.g. `not_draft`. It reaches the client as `details.guard` (§7.2). */
export type GuardCode = string;

/** The guard code that answers WINDOW_CLOSED rather than CONFLICT_STATE ("a guard code with its own message", §7.2). */
export const WINDOW_CLOSED_GUARD: GuardCode = 'window_closed';

export interface Guard {
  readonly stmt: D1PreparedStatement;
  readonly code: GuardCode;
}

const GUARD_CODE = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * Passes when `existsSql` returns a row; otherwise the batch fails with this guard's code:
 * `INSERT INTO batch_guard (code) SELECT '<code>' WHERE NOT EXISTS (<existsSql>)`.
 * `existsSql` uses `:name` placeholders, bound from `params`.
 */
export function guardExists(db: D1Database, code: GuardCode, existsSql: string, params: SqlParams = {}): Guard {
  if (!GUARD_CODE.test(code)) throw new AppError('INTERNAL', { reason: 'guard_code_invalid' });
  // The code is checked against GUARD_CODE above, so it is safe as a literal and saves a bind.
  // The newlines keep a trailing `--` comment in the precondition from swallowing the `)`.
  const stmt = prepare(db, `INSERT INTO batch_guard (code) SELECT '${code}' WHERE NOT EXISTS (\n${existsSql}\n)`, params);
  return { stmt, code };
}

/** The error a failed guard answers with (§7.2). */
export function guardError(code: GuardCode): AppError {
  if (code === WINDOW_CLOSED_GUARD) return new AppError('WINDOW_CLOSED', { reason: `guard:${code}` });
  return new AppError('CONFLICT_STATE', { details: { guard: code }, reason: `guard:${code}` });
}
