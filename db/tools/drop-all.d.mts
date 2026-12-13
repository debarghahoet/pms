export interface SqliteMasterRow {
  type: string;
  name: string;
  tbl_name?: string;
  sql?: string | null;
}
export interface TableShape {
  foreignKeys: { columns: string[]; parent: string }[];
  notNull: Set<string>;
}
export interface DropPlan {
  breaks: { table: string; columns: string[] }[];
  order: string[];
}
export function isInternal(name: string): boolean;
export function tableShape(sql: string | null | undefined): TableShape;
export function dropPlan(tables: readonly SqliteMasterRow[]): DropPlan;
export function tableDropOrder(tables: readonly SqliteMasterRow[]): string[];
export function dropAllSql(objects: readonly SqliteMasterRow[]): string;
export function userTables(objects: readonly SqliteMasterRow[]): string[];
export function objectsFromJson(json: unknown): SqliteMasterRow[];
