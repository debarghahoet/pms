// drizzle-kit generates the tables, CHECKs and indexes from db/schema (08 §13.1, D70). Run it through
// `npm run db:generate`, never on its own: that pipeline also adds WITHOUT ROWID, the version triggers
// and db/expected-schema.json (db/tools/generate.mjs). Only `generate` is used here: nothing connects
// to a database, and only CI's `wrangler d1 migrations apply` changes a remote schema (D70).
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './db/schema/index.ts',
  out: './db/migrations',
  breakpoints: true,
  strict: true,
  verbose: true,
});
