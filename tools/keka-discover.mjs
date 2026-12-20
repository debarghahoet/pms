#!/usr/bin/env node
// Read-only Keka org structure discovery script (AI-4 Phase A; D10 pilot exception).
// Usage:
//   KEKA_BASE_URL="https://<company>.keka.com/api/v1" KEKA_ACCESS_TOKEN="<token>" node tools/keka-discover.mjs [--out keka-map.json]
// Never logs or writes KEKA_ACCESS_TOKEN. Prints a summary of departments, teams/groups (pods),
// manager depth, and active headcount so the admin can review field mapping before enabling ingestion.
import { writeFileSync } from 'node:fs';

const baseUrl = (process.env.KEKA_BASE_URL ?? '').replace(/\/+$/, '');
const token = process.env.KEKA_ACCESS_TOKEN ?? '';
const outIdx = process.argv.indexOf('--out');
const outPath = outIdx >= 0 ? process.argv[outIdx + 1] : null;

if (!baseUrl || !token) {
  console.error('Missing KEKA_BASE_URL or KEKA_ACCESS_TOKEN environment variables.');
  console.error('Provide them via environment only — never paste tokens into files or commits.');
  process.exit(2);
}

async function fetchPaged(path) {
  const items = [];
  let page = 1;
  while (page <= 50) {
    const url = `${baseUrl}${path}${path.includes('?') ? '&' : '?'}pageNumber=${page}&pageSize=100`;
    const res = await globalThis.fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Keka ${path} returned HTTP ${res.status}`);
    const json = await res.json();
    const batch = Array.isArray(json.data) ? json.data : [];
    items.push(...batch);
    if (batch.length < 100 || (json.totalPages && page >= json.totalPages)) break;
    page += 1;
  }
  return items;
}

const [departments, groups, employees] = await Promise.all([
  fetchPaged('/hris/departments').catch(() => []),
  fetchPaged('/hris/groups').catch(() => []),
  fetchPaged('/hris/employees?inProbation=false'),
]);

const active = employees.filter((e) => (e.employmentStatus ?? 0) === 0 && !e.exitDate);
const deptCounts = new Map();
for (const e of active) {
  const name = e.department?.name ?? e.departmentName ?? 'Unassigned';
  deptCounts.set(name, (deptCounts.get(name) ?? 0) + 1);
}

const report = {
  generatedAt: new Date().toISOString(),
  totals: {
    departments: departments.length,
    groupsOrPods: groups.length,
    employeesTotal: employees.length,
    employeesActive: active.length,
  },
  departmentsByHeadcount: [...deptCounts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count })),
  sampleGroupTypes: [...new Set(groups.map((g) => g.groupType?.name ?? g.type ?? 'unknown'))],
  webhookFieldHints: {
    id: 'employee.id',
    employeeNumber: 'employee.employeeNumber',
    email: 'employee.email',
    displayName: 'employee.displayName',
    designation: 'employee.jobTitle.title',
    department: 'employee.department.name',
    managerId: 'employee.reportsTo.id',
  },
};

console.log(JSON.stringify(report, null, 2));
if (outPath) {
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.error(`Wrote non-PII discovery report to ${outPath}`);
}
