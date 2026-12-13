export interface SqliteMasterRow {
  type: string;
  name: string;
  tbl_name?: string;
  sql?: string | null;
}
export function isInternal(name: string): boolean;
export function objectsFromJson(json: unknown): SqliteMasterRow[];
export function tableDropOrder(tables: readonly SqliteMasterRow[]): string[];
export function dropAllSql(objects: readonly SqliteMasterRow[]): string;
export function userTables(objects: readonly SqliteMasterRow[]): string[];
