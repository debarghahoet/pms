// API-006, the health check JOB-24 calls (08 §7.3). No person data.
import { z } from 'zod';
import { type Endpoint, Instant } from './http.ts';

/** 08 §7.3 less `lastSyncAt`: D10 removes the sync, and JOB-24 drops its check (08 §A4.8). */
export const Health = z.strictObject({
  ok: z.boolean(),
  db: z.boolean(),
  quotaPct: z.number().min(0),
  lastTickAt: Instant.nullable(),
});
export type Health = z.infer<typeof Health>;

export const HEALTH_ENDPOINTS = {
  'API-006': { id: 'API-006', method: 'GET', path: '/healthz', response: Health },
} as const satisfies Record<string, Endpoint>;
