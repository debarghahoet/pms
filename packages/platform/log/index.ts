// The only logger (08 §2.4, LL-25). One JSON line per event. Values are primitives only,
// so record content can't be logged by accident; keys that look sensitive are redacted.
import { CLASS_POLICY, ERROR_CODES, type ErrorCode, toAppError } from '../errors/index.ts';
import { nowUtc } from '../time/index.ts';

type Level = 'debug' | 'info' | 'warn' | 'error';
export type LogValue = string | number | boolean | null | undefined;
export type LogFields = Readonly<Record<string, LogValue>>;

const SENSITIVE_KEY = /(token|secret|password|cookie|authorization|content|note|comment|text|email|name)/i;

export function redact(fields: LogFields): Record<string, LogValue> {
  const out: Record<string, LogValue> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (SENSITIVE_KEY.test(key)) out[key] = '[redacted]';
    // The type allows primitives only; a cast can't smuggle an object, array or bigint in.
    else out[key] = value === null || ['string', 'number', 'boolean', 'undefined'].includes(typeof value) ? value : '[dropped]';
  }
  return out;
}

function emit(level: Level, event: string, context: LogFields, fields: LogFields = {}): void {
  const line = JSON.stringify({ level, event, ...redact(context), ...redact(fields) });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

/** The per-request (pms-web) or per-tick (pms-jobs) summary line of 08 §15.1. */
export interface RequestLine {
  readonly rid: string;
  readonly w: 'pms-web' | 'pms-jobs';
  /** The route pattern (`POST /api/v1/records/:id/submit`), never the path with values in it. */
  readonly route: string;
  readonly status: number | null;
  readonly ms: number;
  /** D1 queries (a batch counts once), rows read and rows written: from the invocation's Budget. */
  readonly q: number;
  readonly rr: number;
  readonly rw: number;
  readonly code: ErrorCode | null;
  /** The named batch the request ran (`B-04`), if any. */
  readonly batch: string | null;
  /** The first 8 hex characters of the session hash; longer values are cut to 8. */
  readonly sess: string | null;
}

const MAX_FRAMES = 8;

/** Stack frames without the message line, which may carry data from outside the code. */
function frames(e: unknown): string | undefined {
  if (!(e instanceof Error) || e.stack === undefined) return undefined;
  const lines = e.stack.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('at '));
  return lines.slice(0, MAX_FRAMES).join(' | ');
}

export interface Logger {
  debug(event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
  /** A logger whose lines also carry these fields: the request context (`rid`, `w`, `sess`, `route`). */
  with(context: LogFields): Logger;
  /**
   * An error at the level its class sets (§15.3), as its code and log-only reason. Anything that
   * is not an AppError is INTERNAL and is logged with its type and stack frames, never its message.
   */
  failure(event: string, err: unknown, fields?: LogFields): void;
  /** The §15.1 summary line, at the level of its error code, or info. */
  request(line: RequestLine): void;
}

function makeLogger(context: LogFields): Logger {
  return {
    debug: (event, fields) => emit('debug', event, context, fields),
    info: (event, fields) => emit('info', event, context, fields),
    warn: (event, fields) => emit('warn', event, context, fields),
    error: (event, fields) => emit('error', event, context, fields),
    with: (more) => makeLogger({ ...context, ...more }),
    failure: (event, err, fields = {}) => {
      const e = toAppError(err);
      const bug = e.code === 'INTERNAL';
      const source = bug && e.cause !== undefined ? e.cause : e;
      emit(CLASS_POLICY[e.errorClass].log, event, context, {
        ...fields,
        code: e.code,
        reason: e.reason,
        error: bug ? (source instanceof Error ? source.name : typeof source) : undefined,
        stack: bug ? frames(source) : undefined,
      });
    },
    request: (line) => {
      const level = line.code === null ? 'info' : CLASS_POLICY[ERROR_CODES[line.code].class].log;
      emit(level, line.w === 'pms-jobs' ? 'tick' : 'request', context, {
        t: nowUtc(),
        ...line,
        sess: line.sess === null ? null : line.sess.slice(0, 8),
      });
    },
  };
}

export const log: Logger = makeLogger({});
