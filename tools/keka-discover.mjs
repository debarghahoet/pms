#!/usr/bin/env node
// Read-only Keka structure discovery (AI-4 Phase A; D10 pilot exception). Prints COUNTS AND STRUCTURE ONLY: how many
// departments, groups and group types, employees by department (department names are structure, not people), how deep
// the reporting chain goes, and which field names an employee record has. It never prints a name, an email or an id of a
// person, and never a credential.
//
// Credentials are read from four files, never from the command line or the environment (so no process list or shell
// history holds them): pms-progress/.pilot-secrets/KEKA_CLIENT_ID, KEKA_CLIENT_SECRET, KEKA_API_KEY, KEKA_COMPANY_URL
// (https://company.keka.com). Run:  node tools/keka-discover.mjs [--secrets <dir>]
// Keka's API: POST https://login.keka.com/connect/token (form-encoded grant_type=kekaapi, scope=kekaapi, client_id,
// client_secret, api_key), then Bearer on https://<company>.keka.com/api/v1/... at 50 requests a minute.
/* global fetch, setTimeout, URLSearchParams */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const argIdx = process.argv.indexOf('--secrets');
// Without --secrets: walk up from this script until a `pms-progress/.pilot-secrets` folder exists (the script may sit in the
// main checkout or in any worktree under it).
function findSecretsDir() {
  let at = here;
  for (let i = 0; i < 8; i++) {
    const candidate = join(at, 'pms-progress', '.pilot-secrets');
    if (existsSync(candidate)) return candidate;
    const up = dirname(at);
    if (up === at) break;
    at = up;
  }
  return join(here, 'pms-progress', '.pilot-secrets');
}
const dir = argIdx >= 0 ? process.argv[argIdx + 1] : findSecretsDir();

function secret(name) {
  try {
    return readFileSync(join(dir, name), 'utf8').trim();
  } catch {
    return '';
  }
}

const clientId = secret('KEKA_CLIENT_ID');
const clientSecret = secret('KEKA_CLIENT_SECRET');
const apiKey = secret('KEKA_API_KEY');
const companyUrl = secret('KEKA_COMPANY_URL');
if (!clientId || !clientSecret || !apiKey || !companyUrl) {
  console.error('Keka credentials are not all set: KEKA_CLIENT_ID, KEKA_CLIENT_SECRET, KEKA_API_KEY and KEKA_COMPANY_URL must be non-empty files in the secrets folder (looked in ' + dir + '; use --secrets <dir> to point elsewhere). Nothing was called.');
  process.exit(2);
}
let company;
try {
  company = new URL(companyUrl);
} catch {
  console.error('KEKA_COMPANY_URL is not a web address.');
  process.exit(2);
}
if (company.protocol !== 'https:') {
  console.error('KEKA_COMPANY_URL must be an https address.');
  process.exit(2);
}
const sandbox = company.hostname.endsWith('.kekademo.com');
const tokenUrl = sandbox ? 'https://login.kekademo.com/connect/token' : 'https://login.keka.com/connect/token';
const base = `${company.origin}/api/v1`;

// Keka allows 50 requests a minute; this script makes a few dozen at most and paces itself.
const GAP_MS = 1300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function token() {
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': 'pms-pilot-discover' },
    body: new URLSearchParams({ grant_type: 'kekaapi', scope: 'kekaapi', client_id: clientId, client_secret: clientSecret, api_key: apiKey }).toString(),
  });
  if (!res.ok) throw new Error(`Keka refused the credentials (HTTP ${res.status}).`);
  const body = await res.json();
  if (typeof body.access_token !== 'string') throw new Error('Keka answered the token request without a token.');
  return body.access_token;
}

const accessToken = await token();

/** A page-by-page read. A non-200 stops the run with its status: a 401 is never swallowed into an empty list. */
async function paged(path) {
  const items = [];
  for (let page = 1; page <= 50; page++) {
    await sleep(GAP_MS);
    const url = `${base}${path}${path.includes('?') ? '&' : '?'}pageNumber=${page}&pageSize=200`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json', 'User-Agent': 'pms-pilot-discover' } });
    if (!res.ok) throw new Error(`Keka ${path} answered HTTP ${res.status}.`);
    const json = await res.json();
    const batch = Array.isArray(json.data) ? json.data : Array.isArray(json) ? json : [];
    items.push(...batch);
    if (batch.length === 0 || page >= (json.totalPages ?? page)) break;
  }
  return items;
}

const departments = await paged('/hris/departments');
const groups = await paged('/hris/groups');
const groupTypes = await paged('/hris/grouptypes');
// Working people only (employmentStatus=Working). No `inProbation` filter: it would drop people on probation.
const employees = await paged('/hris/employees?employmentStatus=Working');

const deptName = (e) => {
  if (typeof e.department === 'string') return e.department;
  if (e.department && typeof e.department === 'object') return e.department.name ?? e.department.title ?? null;
  if (typeof e.departmentName === 'string') return e.departmentName;
  if (Array.isArray(e.groups)) {
    const g = e.groups.find((x) => /department/i.test(typeof x?.groupType === 'string' ? x.groupType : (x?.groupType?.name ?? '')));
    if (g) return g.title ?? g.name ?? null;
  }
  return null;
};

const byDept = new Map();
for (const e of employees) {
  const n = deptName(e) ?? '(none found on the employee record)';
  byDept.set(n, (byDept.get(n) ?? 0) + 1);
}

// Manager depth from reportsTo ids (ids stay in memory, never printed).
const reportsTo = new Map(employees.map((e) => [e.id, e.reportsTo?.id ?? null]));
function depth(id) {
  let d = 0;
  const seen = new Set();
  let cur = reportsTo.get(id) ?? null;
  while (cur !== null && !seen.has(cur) && d < 100) {
    seen.add(cur);
    d += 1;
    cur = reportsTo.get(cur) ?? null;
  }
  return d;
}
const depths = employees.map((e) => depth(e.id));
const maxDepth = depths.reduce((a, b) => Math.max(a, b), 0);
const noManager = employees.filter((e) => !e.reportsTo?.id).length;
const managerOutsideSet = employees.filter((e) => e.reportsTo?.id && !reportsTo.has(e.reportsTo.id)).length;

const fieldNames = new Set();
for (const e of employees) for (const k of Object.keys(e)) fieldNames.add(k);

const typeName = (g) => String(g?.groupTypeId ?? g?.groupType?.id ?? 'unknown');
const groupsByType = new Map();
for (const g of groups) groupsByType.set(typeName(g), (groupsByType.get(typeName(g)) ?? 0) + 1);

console.log(
  JSON.stringify(
    {
      sandbox,
      departments: { total: departments.length, archived: departments.filter((d) => d.isArchived === true).length, withParent: departments.filter((d) => d.parentId).length },
      groupTypes: { total: groupTypes.length, names: groupTypes.map((t) => t.name ?? t.title ?? '(unnamed)') },
      groups: { total: groups.length, byGroupTypeId: Object.fromEntries(groupsByType) },
      employees: {
        working: employees.length,
        byDepartment: Object.fromEntries([...byDept.entries()].sort((a, b) => b[1] - a[1])),
        withoutManager: noManager,
        managerNotInWorkingSet: managerOutsideSet,
        managerChainDepth: { max: maxDepth, histogram: Object.fromEntries([...new Set(depths)].sort((a, b) => a - b).map((d) => [d, depths.filter((x) => x === d).length])) },
        recordFieldNames: [...fieldNames].sort(),
      },
    },
    null,
    2,
  ),
);
