// The batch platform (08 §2.4 platform/db, §5.0, WI-LL-04). dal/ builds statements with `prepare`,
// `guardExists` and `chunkInsert`; the route or job runs them through `runBatch` or `readBatch`.
// The Drizzle client factory 08 §2.1 also lists here is not built yet: it needs drizzle-orm as a
// runtime dependency of this package.
export { type BatchContext, type BatchPlan, type BatchResult, type Idempotency, idemDedupeKey, readBatch, runBatch, type Stmt, type VersionBump } from './batch.ts';
export { chunkInsert, type ChunkInsertOptions } from './chunk.ts';
export { classifyD1Error, type D1ErrorClass, type D1ErrorKind, QUOTA_TEXT } from './classify.ts';
export { type Guard, type GuardCode, guardError, guardExists, WINDOW_CLOSED_GUARD } from './guard.ts';
export { bindValues, compileNamed, type CompiledSql, MAX_BINDS, prepare, type SqlParams, type SqlValue } from './sql.ts';
