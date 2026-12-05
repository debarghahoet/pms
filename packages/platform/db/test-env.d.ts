// The bindings `*.worker.test.ts` files get from the Workers test pool (vitest.config.ts):
// a local D1 under the same binding name the apps use (apps/*/wrangler.toml).
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
  }
}
