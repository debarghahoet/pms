// The pilot's endpoint tables as a whole: what is served is exactly what the contracts declare, inside the pilot's id
// range and path root, with GET and POST only; and the workspace allowlist names no module the pilot leaves out.
import {
  API_ENDPOINTS,
  PILOT_ENDPOINTS,
  PILOT_KEKA_ENDPOINTS,
  PILOT_KPI_ENDPOINTS,
  PILOT_NOTIFY_ENDPOINTS,
  PILOT_ORG_ENDPOINTS,
  PILOT_SELF_FEEDBACK_ENDPOINTS,
  type WsEndpoint,
} from '@pms/contracts/api';
import { PILOT_WORKSPACE_ENDPOINTS, WORKSPACE_ENDPOINTS } from '@pms/workspace';
import { describe, expect, it } from 'vitest';
import { PILOT_ENDPOINTS_SERVED } from './index.ts';
import { kpisEndpoints } from './kpis/endpoints.ts';
import { notifyEndpoints } from './notify/endpoints.ts';
import { pilotOrgEndpoints } from './org/endpoints.ts';
import { selfFeedbackEndpoints } from './self-feedback/endpoints.ts';

const FOLDERS = [
  // the KPIs (API-370 to API-379), and API-414, a person's own team, added once 370 to 413 were all taken
  { name: 'kpis', contracts: PILOT_KPI_ENDPOINTS as Readonly<Record<string, WsEndpoint>>, served: kpisEndpoints, from: 370, to: 379, also: [414] },
  { name: 'self-feedback', contracts: PILOT_SELF_FEEDBACK_ENDPOINTS as Readonly<Record<string, WsEndpoint>>, served: selfFeedbackEndpoints, from: 380, to: 389 },
  // the org folder serves the org tree (API-390 to API-402) and the Keka preview, replay, departments and import (API-403, 404, 412, 413, and 415, the open mismatches, after API-414 was taken; pilot-keka.ts), and 416 and 417, the sign-in matters for HR admins
  { name: 'org', contracts: { ...PILOT_ORG_ENDPOINTS, ...PILOT_KEKA_ENDPOINTS } as Readonly<Record<string, WsEndpoint>>, served: pilotOrgEndpoints, from: 390, to: 413, also: [415, 416, 417] },
  // the notifications (P12): the inbox, the email settings and the reminders run
  { name: 'notify', contracts: PILOT_NOTIFY_ENDPOINTS as Readonly<Record<string, WsEndpoint>>, served: notifyEndpoints, from: 405, to: 411 },
] as const;

describe.each(FOLDERS)('the pilot $name folder', (folder) => {
  const { contracts, served, from, to } = folder;
  const also: readonly number[] = 'also' in folder ? folder.also : [];
  it('keeps its ids in its range and its paths under /api/v1/pilot, with GET and POST only', () => {
    for (const [key, e] of Object.entries(contracts)) {
      expect(e.id, key).toBe(key);
      const n = Number(key.slice(4));
      expect((n >= from && n <= to) || also.includes(n), `${key} is outside API-${from} to API-${to}`).toBe(true);
      expect(e.path, key).toMatch(/^\/api\/v1\/pilot\//);
      expect(['GET', 'POST'], key).toContain(e.method);
    }
  });

  it('serves each of its contract entries once, and nothing else', () => {
    const all: Readonly<Record<string, unknown>> = API_ENDPOINTS;
    expect(served.map((r) => r.contract.id).sort()).toEqual(Object.keys(contracts).sort());
    for (const r of served) expect(r.contract, r.contract.id).toBe(all[r.contract.id]);
  });
});

describe('the pilot as a whole', () => {
  it('serves every pilot contract entry, once', () => {
    expect(PILOT_ENDPOINTS_SERVED.map((r) => r.contract.id).sort()).toEqual(
      [...Object.keys(PILOT_ENDPOINTS), ...Object.keys(PILOT_ORG_ENDPOINTS), ...Object.keys(PILOT_KEKA_ENDPOINTS), ...Object.keys(PILOT_NOTIFY_ENDPOINTS)].sort(),
    );
  });

  it('keeps ids and routes unique across the pilot and the workspace', () => {
    const all = [...WORKSPACE_ENDPOINTS, ...PILOT_ENDPOINTS_SERVED].map((r) => r.contract);
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    expect(new Set(all.map((e) => `${e.method} ${e.path}`)).size).toBe(all.length);
  });

  it('allowlists organisation, preferences, view-as and people, and nothing else of the workspace', () => {
    const roots = new Set(PILOT_WORKSPACE_ENDPOINTS.map((r) => r.contract.path.split('/')[3]));
    expect([...roots].sort()).toEqual(['org', 'people']);
    const served = new Set(WORKSPACE_ENDPOINTS.map((r) => r.contract.id));
    for (const r of PILOT_WORKSPACE_ENDPOINTS) expect(served.has(r.contract.id), r.contract.id).toBe(true);
  });
});
