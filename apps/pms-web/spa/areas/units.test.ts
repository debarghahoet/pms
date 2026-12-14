// @vitest-environment node
// A unit word agrees with its number (ui-standards 4): "+1 pt", "Up 1 pt", "1 goal", never "+1 pts" or "1 goals". The formatters are tested over 0, 1 and 2,
// and the source of every copy module and server-built text is read for a unit written as a fixed plural string.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { plural, pointsWord, signedPoints } from '../shared/counts.ts';
import { changeText } from './_kit/seriesChange.ts';
import { GOALS } from './goals/copy.ts';
import { HOME_PAGE } from './home/copy.ts';
import { TARGETS } from './targets/copy.ts';
import { TEAM } from './team/copy.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'dist' || name === '.wrangler') return [];
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) && !name.endsWith('fixtures.ts') ? [path] : [];
  });
}

describe('units take their count', () => {
  it('the points word is singular for one and plural for 0 and 2', () => {
    expect([0, 1, 2, -1, -2, 1.04].map(pointsWord)).toEqual(['pts', 'pt', 'pts', 'pt', 'pts', 'pt']);
    expect(signedPoints(1)).toBe('+1 pt');
    expect(signedPoints(-1)).toBe('-1 pt');
    expect(signedPoints(2)).toBe('+2 pts');
  });

  it('every area gives the unit of a change as a function of the change', () => {
    for (const unit of [HOME_PAGE.period.pts, TEAM.period.pts, TARGETS.tiles.points, GOALS.tiles.pts]) {
      expect(typeof unit).toBe('function');
      expect([0, 1, 2].map((n) => unit(n))).toEqual(['pts', 'pt', 'pts']);
    }
  });

  it('a legend change says "1 pt" for one point', () => {
    expect(changeText({ change: 1, since: '1 Oct' })).toBe('+1 pt since 1 Oct');
    expect(changeText({ change: -1, since: '1 Oct' })).toBe('-1 pt since 1 Oct');
    expect(changeText({ change: 5, since: '1 Oct' })).toBe('+5 pts since 1 Oct');
  });

  it('plural agrees with the count', () => {
    expect([0, 1, 2].map((n) => plural(n, 'goal', 'goals'))).toEqual(['0 goals', '1 goal', '2 goals']);
    expect(GOALS.breakdown.summary(1, 1)).toBe('1 of 1 goal is on track.');
    expect(GOALS.breakdown.summary(2, 3)).toBe('2 of 3 goals are on track.');
  });

  it('no source writes a unit as a fixed plural string', () => {
    const files = [...sources(join(ROOT, 'apps/pms-web/spa')), ...sources(join(ROOT, 'modules')), ...sources(join(ROOT, 'packages/contracts'))].filter((f) => !f.endsWith('Gallery.tsx') && !f.endsWith('shared/counts.ts'));
    // an interpolated count straight before a plural unit word: the word must come from plural() or a test of the count
    const UNITS = 'pts|points|goals|targets|people|days|weeks|months|hours|minutes|items|steps|lines|pointers|questions|reviews|check-ins|responses|key results|reports';
    const COUNT_THEN_PLURAL = new RegExp(`\\$\\{(?:String\\()?[A-Za-z_.]+\\)?\\}\\s+(${UNITS})\\b`);
    // a unit field that is only a plural word ("pts: 'pts'")
    const FIXED_FIELD = /\b(pts|points|deltaUnit|unit)\s*:\s*'(pts|points)'/;
    // what is allowed: a count that is a constant limit (never 1) or part of "of N <unit>", a total read with its "of"
    const ALLOWED = [/ of \$\{[^}]*\} (people|goals|targets|steps)/, /at least \$\{String\(min\)\} people/, /for \$\{minutes\} minutes/, /at most \$\{String\(\w+\)\} (questions|reviewers)/, /first \$\{max\} lines/, /vs \$\{SPAN_WEEKS\} weeks ago/];
    const bad: string[] = [];
    for (const file of files) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '');
        if (/^\s*(\*|\/\*)/.test(code)) return;
        const where = `${relative(ROOT, file)}:${i + 1}: ${line.trim()}`;
        if (FIXED_FIELD.test(code)) bad.push(where);
        if (/[\d}]\s+pts\b/.test(code) && !/pointsWord|signedPoints/.test(code)) bad.push(where);
        if (COUNT_THEN_PLURAL.test(code) && !ALLOWED.some((a) => a.test(code)) && !/plural\(|=== 1/.test(code)) bad.push(where);
      });
    }
    expect(bad).toEqual([]);
  });
});
