// What the seed builder produces: rows in insert order, split into two tiers (08 §A2; WI-LL-07).
// - 'plain': no free text, so no secret is needed to write it. It applies on its own.
// - 'content': rows whose columns are encrypted (D62, §12.2), sealed with the environment's content key when the
//   SQL is written, plus every row that depends on them. Nothing in the plain tier refers to a content row.
// A `link` fills a pointer that two tables hold to each other (programme.current_version_id, assignment.record_id),
// after both rows exist, as a guarded update that a second run leaves alone.
import type { Aad } from '@pms/platform/crypto/content';

export type Tier = 'plain' | 'content';
export type Scalar = string | number | null;

/** A value to encrypt into a `_ct` column: plaintext, its AAD (§12.2) and the business date that picks the key. */
export interface Sealed {
  readonly plain: string;
  readonly aad: Aad;
  readonly on: string;
}
export type Cell = Scalar | Sealed;
export type Row = Readonly<Record<string, Cell>>;

export interface InsertOp {
  readonly op: 'insert';
  readonly tier: Tier;
  readonly table: string;
  readonly row: Row;
  /** An SQL condition (a constant of the seed, never user text) the database must also meet for the row to be written: the rows it hangs on are as the seed left them. */
  readonly when?: string;
}
export interface LinkOp {
  readonly op: 'link';
  readonly tier: Tier;
  readonly table: string;
  readonly id: string;
  readonly column: string;
  readonly value: string;
  readonly at: string;
}
/** Fills a `_ct` column of a row another tier inserted: `UPDATE <table> SET <column> = <sealed> WHERE id = <id> AND <column> IS NULL`. */
export interface FillOp {
  readonly op: 'fill';
  readonly tier: Tier;
  readonly table: string;
  readonly id: string;
  readonly column: string;
  readonly value: Sealed;
}
export type Op = InsertOp | LinkOp | FillOp;

export const isSealed = (c: Cell): c is Sealed => typeof c === 'object' && c !== null;

/** A row value to seal, bound to `<table>|<column>|<rowId>|<version>` (§12.2) and keyed by its business date. */
export const sealedRow = (table: string, column: string, rowId: string, version: number, plain: string, on: string): Sealed => ({
  plain,
  aad: { kind: 'row', table, column, rowId, version },
  on,
});

export class SeedWriter {
  readonly ops: Op[] = [];
  private readonly keys = new Set<string>();

  /** One row. A second row with the same table and id is a builder bug, so it throws. */
  insert(table: string, row: Row, tier: Tier = 'plain', when?: string): void {
    const id = row.id;
    if (typeof id === 'string') {
      const key = `${table}|${id}`;
      if (this.keys.has(key)) throw new Error(`seed: ${table} ${id} written twice`);
      this.keys.add(key);
    }
    this.ops.push(when === undefined ? { op: 'insert', tier, table, row } : { op: 'insert', tier, table, row, when });
  }

  /** `UPDATE <table> SET <column> = <value> … WHERE id = <id> AND <column> IS NULL`, with the version bump (LL-02). */
  link(table: string, id: string, column: string, value: string, at: string, tier: Tier = 'plain'): void {
    this.ops.push({ op: 'link', tier, table, id, column, value, at });
  }

  /** Seals one column of a row already inserted (in the plain tier) with free text, so the plain tier stays free of it. A second run leaves a filled column alone. */
  fill(table: string, id: string, column: string, value: Sealed, tier: Tier = 'content'): void {
    this.ops.push({ op: 'fill', tier, table, id, column, value });
  }

  rows(table: string): Row[] {
    return this.ops.filter((o): o is InsertOp => o.op === 'insert' && o.table === table).map((o) => o.row);
  }
}
