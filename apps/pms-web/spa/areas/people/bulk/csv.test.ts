// The file of people: how it is read, and what is wrong with each line before a request is made. Synthetic people only.
import { describe, expect, it } from 'vitest';
import { CSV_MAX_LINES, CSV_TEMPLATE, parseCsv, readPeople } from './csv.ts';

const DEPARTMENTS = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'Technology' },
  { id: '00000000-0000-4000-8000-000000000002', name: 'Operations' },
];

describe('parseCsv', () => {
  it('reads quotes, doubled quotes and line breaks inside a cell, in any line ending', () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n"line\nbreak",x,y\rlast,,')).toEqual([
      ['a', 'b, c', 'd "e"'],
      ['line\nbreak', 'x', 'y'],
      ['last', '', ''],
    ]);
  });

  it('ignores a byte order mark and a trailing line break, and finds tabs and semicolons', () => {
    expect(parseCsv('﻿a,b\n')).toEqual([['a', 'b']]);
    expect(parseCsv('a\tb\tc\n1\t2\t3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']]);
    expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('')).toEqual([]);
  });
});

describe('readPeople', () => {
  it('reads the template header, and a line for each person', () => {
    const text = `${CSV_TEMPLATE}Tech.Engineer.A@Synthetic.Example, Tech Engineer A ,Engineer,technology,tech.manager.a@synthetic.example\r\ntech.manager.a@synthetic.example,Tech Manager A,Manager,Operations,\r\n\r\n`;
    const { people, truncated } = readPeople(text, DEPARTMENTS);
    expect(truncated).toBe(false);
    expect(people).toEqual([
      {
        line: 2,
        workEmail: 'tech.engineer.a@synthetic.example',
        displayName: 'Tech Engineer A',
        designation: 'Engineer',
        departmentName: 'technology',
        departmentId: DEPARTMENTS[0]?.id,
        managerEmail: 'tech.manager.a@synthetic.example',
        companyCode: '',
        problems: [],
      },
      {
        line: 3,
        workEmail: 'tech.manager.a@synthetic.example',
        displayName: 'Tech Manager A',
        designation: 'Manager',
        departmentName: 'Operations',
        departmentId: DEPARTMENTS[1]?.id,
        managerEmail: '',
        companyCode: '',
        problems: [],
      },
    ]);
  });

  it('reads a file with no header in the same order, and a header whose columns are in another order', () => {
    const plain = readPeople('tech.engineer.b@synthetic.example,Tech Engineer B\n', DEPARTMENTS);
    expect(plain.people[0]).toMatchObject({ line: 1, workEmail: 'tech.engineer.b@synthetic.example', displayName: 'Tech Engineer B', designation: '' });
    const moved = readPeople('Name,Department,Work email\nTech Engineer C,Operations,tech.engineer.c@synthetic.example\n', DEPARTMENTS);
    expect(moved.people[0]).toMatchObject({ workEmail: 'tech.engineer.c@synthetic.example', displayName: 'Tech Engineer C', departmentId: DEPARTMENTS[1]?.id });
  });

  it('reads an optional company code, refusing one that is too long or on two lines', () => {
    const { people } = readPeople([`h@synthetic.example,Tech Engineer H,,,, SYN-801 `, 'i@synthetic.example,Tech Engineer I,,,,SYN-801', `j@synthetic.example,Tech Engineer J,,,,${'9'.repeat(41)}`].join('\n'), DEPARTMENTS);
    expect(people.map((p) => [p.companyCode.slice(0, 7), p.problems.map((x) => x.kind)])).toEqual([['SYN-801', []], ['SYN-801', ['codeTwice']], ['9999999', ['codeLong']]]);
    const headed = readPeople('Company code,Name,Work email\nSYN-802,Tech Engineer K,k@synthetic.example\n', DEPARTMENTS);
    expect(headed.people[0]).toMatchObject({ companyCode: 'SYN-802', displayName: 'Tech Engineer K', problems: [] });
  });

  it('names what is wrong with each line', () => {
    const { people } = readPeople(
      [
        'a@synthetic.example,Tech Engineer A,,,',
        'a@synthetic.example,Tech Engineer A again,,,',
        'not-an-address,Tech Engineer B,,,',
        'c@synthetic.example,,,,',
        `d@synthetic.example,${'x'.repeat(121)},${'y'.repeat(121)},,`,
        'e@synthetic.example,Tech Engineer E,,Nowhere,',
        'f@synthetic.example,Tech Engineer F,,,not-an-address',
        'g@synthetic.example,Tech Engineer G,,,G@synthetic.example',
        'h@synthetic.example',
      ].join('\n'),
      DEPARTMENTS,
    );
    expect(people.map((p) => p.problems.map((x) => x.kind))).toEqual([
      [],
      ['emailTwice'],
      ['email'],
      ['name'],
      ['nameLong', 'designationLong'],
      ['department'],
      ['manager'],
      ['managerSelf'],
      ['columns', 'name'],
    ]);
    expect(people[5]?.problems[0]).toEqual({ kind: 'department', name: 'Nowhere' });
  });

  it('reads at most the line cap, and says it cut', () => {
    const lines = Array.from({ length: CSV_MAX_LINES + 3 }, (_, i) => `person.${i}@synthetic.example,Person ${i}`);
    const read = readPeople(lines.join('\n'), DEPARTMENTS);
    expect(read.people).toHaveLength(CSV_MAX_LINES);
    expect(read.truncated).toBe(true);
  });

  it('is empty for nothing, and for a header alone', () => {
    expect(readPeople('', DEPARTMENTS).people).toEqual([]);
    expect(readPeople(CSV_TEMPLATE, DEPARTMENTS).people).toEqual([]);
  });
});
