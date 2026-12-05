// Per-invocation budgets for D1 queries and external subrequests (08 §2.1 quota/, LL-13, LL-23, §15.4).
// platform/db counts each query (a batch counts once) and platform/net each subrequest; going over
// the budget throws before the call is made, so a refusal costs nothing. Rows read and written come from
// D1's meta as reported (the WI-LL-01 spike found index entries counted as written rows) and feed the
// §15.1 log line. The daily quota guard (LL-24) lives here too once quota_status exists (WI-LL-16).
import { AppError } from '../errors/index.ts';

export interface Limits {
  readonly queries: number;
  readonly subrequests: number;
}

/** LL-13: a request makes at most 20 D1 queries and 40 external subrequests. */
export const REQUEST_LIMITS: Limits = { queries: 20, subrequests: 40 };
/** §9.1: a tick keeps 5 of Free's 50 queries spare; Free allows 50 subrequests per invocation (§1.2). */
export const TICK_LIMITS: Limits = { queries: 45, subrequests: 50 };
/** LL-23, §9.1: one job chunk inside a tick. */
export const JOB_CHUNK_LIMITS: Limits = { queries: 20, subrequests: 8 };

export interface Usage {
  /** D1 queries (a batch counts once). */
  readonly q: number;
  /** External subrequests. */
  readonly sr: number;
  /** D1 rows read and written, as D1 reports them. */
  readonly rr: number;
  readonly rw: number;
}

export class Budget {
  readonly limits: Limits;
  readonly #parent: Budget | undefined;
  #q = 0;
  #sr = 0;
  #rr = 0;
  #rw = 0;

  constructor(limits: Limits, parent?: Budget) {
    this.limits = limits;
    this.#parent = parent;
  }

  /** A budget inside this one (a job chunk inside a tick): its use counts against both. */
  child(limits: Limits): Budget {
    return new Budget(limits, this);
  }

  /** Throws INTERNAL (reason `query_budget_exceeded`) if any enclosing budget has no query left. */
  countQuery(): void {
    if (this.left().queries < 1) throw new AppError('INTERNAL', { reason: 'query_budget_exceeded' });
    for (const b of this.#chain()) b.#q++;
  }

  /** Throws INTERNAL (reason `subrequest_budget_exceeded`) if any enclosing budget has no subrequest left. */
  countSubrequest(): void {
    if (this.left().subrequests < 1) throw new AppError('INTERNAL', { reason: 'subrequest_budget_exceeded' });
    for (const b of this.#chain()) b.#sr++;
  }

  /** Adds D1's `meta.rows_read` and `meta.rows_written` for a finished query or batch. */
  addRows(read: number, written: number): void {
    for (const b of this.#chain()) {
      b.#rr += read;
      b.#rw += written;
    }
  }

  /** What is left here, never more than any enclosing budget has left. */
  left(): Limits {
    const own = { queries: this.limits.queries - this.#q, subrequests: this.limits.subrequests - this.#sr };
    if (!this.#parent) return own;
    const up = this.#parent.left();
    return { queries: Math.min(own.queries, up.queries), subrequests: Math.min(own.subrequests, up.subrequests) };
  }

  usage(): Usage {
    return { q: this.#q, sr: this.#sr, rr: this.#rr, rw: this.#rw };
  }

  /** This budget and every budget enclosing it. */
  #chain(): Budget[] {
    return this.#parent ? [this, ...this.#parent.#chain()] : [this];
  }
}
