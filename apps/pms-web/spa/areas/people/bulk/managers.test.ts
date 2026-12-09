// The managers a file names, against the people already in the workspace and the file's own lines. Synthetic people only.
import { describe, expect, it } from 'vitest';
import { readPeople } from './csv.ts';
import { managerFindings, managersToLookUp } from './managers.ts';

const lines = (rows: readonly string[]) => readPeople(['Work email,Name,Designation,Department,Manager work email', ...rows].join('\n'), []).people;

describe('managersToLookUp', () => {
  it('asks only about managers the file does not hold itself, once each', () => {
    const file = lines([
      'a@synthetic.example,A,,,boss@synthetic.example',
      'b@synthetic.example,B,,,Boss@synthetic.example',
      'c@synthetic.example,C,,,d@synthetic.example',
      'd@synthetic.example,D,,,',
      'e@synthetic.example,E,,,',
    ]);
    expect(managersToLookUp(file)).toEqual(['boss@synthetic.example']);
  });

  it('asks about nobody when every manager is in the file or there are none', () => {
    expect(managersToLookUp(lines(['a@synthetic.example,A,,,b@synthetic.example', 'b@synthetic.example,B,,,']))).toEqual([]);
    expect(managersToLookUp([])).toEqual([]);
  });

  it('does not ask for the manager of a line that will not be added', () => {
    expect(managersToLookUp(lines(['a@synthetic.example,,,,boss@synthetic.example']))).toEqual([]); // no name: not ready
  });
});

describe('managerFindings', () => {
  const file = lines([
    'a@synthetic.example,A,,,known@synthetic.example', // 2: a manager who exists
    'b@synthetic.example,B,,,stranger@synthetic.example', // 3: neither in the file nor in the list
    'c@synthetic.example,C,,,d@synthetic.example', // 4: in the file, in any order
    'd@synthetic.example,D,,,',
    'e@synthetic.example,E,,,f@synthetic.example', // 6: named by a line that has a problem
    'f@synthetic.example,,,,',
    'g@synthetic.example,G,,,', // 8: no manager
  ]);

  it('flags a line whose manager is neither an existing person nor a ready line of the file, and says which line holds a manager that needs fixing', () => {
    const found = managerFindings(file, new Set(['known@synthetic.example']));
    expect([...found]).toEqual([
      [3, { kind: 'unknown' }],
      [6, { kind: 'fileLine', line: 7 }],
    ]);
  });

  it('counts a manager who exists even when the address is written in another case', () => {
    expect(managerFindings(lines(['a@synthetic.example,A,,,Known@Synthetic.Example']), new Set(['known@synthetic.example'])).size).toBe(0);
  });

  it('claims nothing when the people list could not be asked', () => {
    expect(managerFindings(file, null).size).toBe(0);
  });

  it('does not flag a line that has a problem of its own: it is not added anyway', () => {
    expect(managerFindings(lines(['a@synthetic.example,,,,stranger@synthetic.example']), new Set()).size).toBe(0);
  });
});
