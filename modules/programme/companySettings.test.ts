import { COMPANY_SETTINGS_SEED } from '@pms/contracts/config';
import { isAppError } from '@pms/platform/errors';
import type { IsoDate } from '@pms/platform/time';
import { describe, expect, it } from 'vitest';
import {
  BOOTSTRAP_COMPANY_SETTINGS_ID,
  bootstrapCompanySettingsRow,
  type CompanySettingsCache,
  type CompanySettingsRepository,
  createCompanySettingsLoader,
  memoryCompanySettingsRepository,
} from './companySettings.ts';
import type { CompanySettingsRow } from './engine/companySettings.ts';

const on = (s: string) => s as IsoDate;

/** A repository over a list the test can change, counting reads. */
function countingRepository(rows: CompanySettingsRow[]): CompanySettingsRepository & { reads: number } {
  const repo = {
    reads: 0,
    versions: () => {
      repo.reads += 1;
      return Promise.resolve([...rows]);
    },
  };
  return repo;
}

/** The log-only reason of the INTERNAL error a call throws. */
async function reasonOf(call: Promise<unknown>): Promise<string | undefined> {
  try {
    await call;
  } catch (e) {
    if (isAppError(e) && e.code === 'INTERNAL') return e.reason;
    throw e;
  }
  throw new Error('expected the call to fail');
}

describe('Company settings loader (WI-LL-51, first step)', () => {
  it('serves version 1 from the in-memory repository', async () => {
    const loader = createCompanySettingsLoader(memoryCompanySettingsRepository());
    const v = await loader.inForceOn(on('2027-01-04'));
    expect(v).toMatchObject({ id: BOOTSTRAP_COMPANY_SETTINGS_ID, seq: 1, effectiveFromOn: '2026-04-01' });
    expect(v.settings).toEqual(COMPANY_SETTINGS_SEED);
    expect(await loader.pinned(BOOTSTRAP_COMPANY_SETTINGS_ID)).toBe(v);
  });

  it('fails loudly when nothing is in force, never falling back to the seed', async () => {
    const loader = createCompanySettingsLoader(memoryCompanySettingsRepository());
    expect(await reasonOf(loader.inForceOn(on('2026-03-31')))).toBe('company_settings_none_in_force');
    expect(await reasonOf(createCompanySettingsLoader(memoryCompanySettingsRepository([])).inForceOn(on('2027-01-04')))).toBe(
      'company_settings_none_in_force',
    );
  });

  it('reads a pinned version once, then serves it from the cache', async () => {
    const repo = countingRepository([bootstrapCompanySettingsRow('v1')]);
    const loader = createCompanySettingsLoader(repo);
    const first = await loader.pinned('v1');
    const second = await loader.pinned('v1');
    expect(second).toBe(first);
    expect(repo.reads).toBe(1);
  });

  it('shares a cache between loaders, as one isolate does across requests', async () => {
    const cache: CompanySettingsCache = new Map();
    await createCompanySettingsLoader(memoryCompanySettingsRepository([bootstrapCompanySettingsRow('v1')]), cache).pinned('v1');
    const repo = countingRepository([]);
    expect((await createCompanySettingsLoader(repo, cache).pinned('v1')).id).toBe('v1');
    expect(repo.reads).toBe(0);
  });

  it('never caches by date: a later approval is in force from its first day', async () => {
    const rows = [bootstrapCompanySettingsRow('v1')];
    const repo = countingRepository(rows);
    const loader = createCompanySettingsLoader(repo);
    expect((await loader.inForceOn(on('2027-02-01'))).id).toBe('v1');
    rows.push({ ...bootstrapCompanySettingsRow('v2'), seq: 2, effectiveFromOn: '2027-02-01' });
    expect((await loader.inForceOn(on('2027-02-01'))).id).toBe('v2');
    expect((await loader.inForceOn(on('2027-01-31'))).id).toBe('v1');
    expect(repo.reads).toBe(3);
  });

  it('pins only approved versions it can find', async () => {
    const draft = { ...bootstrapCompanySettingsRow('v2'), seq: 2, state: 'draft' as const, effectiveFromOn: null };
    const loader = createCompanySettingsLoader(memoryCompanySettingsRepository([bootstrapCompanySettingsRow('v1'), draft]));
    expect(await reasonOf(loader.pinned('v2'))).toBe('company_settings_pin_unknown');
    expect(await reasonOf(loader.pinned('missing'))).toBe('company_settings_pin_unknown');
  });

  it('reports a stored fault as INTERNAL and caches nothing for it', async () => {
    const broken = { ...bootstrapCompanySettingsRow('v1'), valuesJson: '{}' };
    const repo = countingRepository([broken]);
    const loader = createCompanySettingsLoader(repo);
    expect(await reasonOf(loader.inForceOn(on('2027-01-04')))).toBe('company_settings_incomplete');
    expect(await reasonOf(loader.pinned('v1'))).toBe('company_settings_incomplete');
    expect(repo.reads).toBe(2);
  });
});
