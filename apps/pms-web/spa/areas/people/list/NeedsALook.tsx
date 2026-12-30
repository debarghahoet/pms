// The pilot's one notice over the admin table for HR admins: Keka's mismatches, who cannot sign in yet, and refused
// sign-ins, counts first, and the list behind it. With nothing open there is nothing on the page; the route reads both with
// the page (people/area.ts).
import { Button, Drawer, InlineMessage, type SummaryItem, SummaryList } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { formatDate, istDateOf } from '../../../format.ts';
import { PRODUCT } from '../../../routing/product.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { Muted, Name, Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import { KEKA_MISMATCH_WORDS } from '../kekaMismatchWords.ts';
import { pilotKekaMismatchesQuery, pilotSigninAttentionQuery } from '../queries.ts';
import { SIGNIN_PROBLEM_WORDS } from '../signInWords.ts';
import styles from './list.module.css';

interface Entry {
  key: string;
  name: string;
  line: string | null;
  rows: SummaryItem[];
}

interface Section {
  title: string;
  help: string;
  entries: Entry[];
  total: number;
}

export function NeedsALook(): ReactNode {
  const { api } = useWorkspace();
  const keka = useQuery({ ...pilotKekaMismatchesQuery(api), enabled: PRODUCT === 'pilot', retry: false });
  const signIn = useQuery({ ...pilotSigninAttentionQuery(api), enabled: PRODUCT === 'pilot', retry: false });
  const [isOpen, setOpen] = useState(false);
  const words = PEOPLE.admin.attention;

  // who has no company address has a section of their own, so Keka's report of the same is not listed twice
  const mismatches = keka.data?.items.filter((item) => item.kind !== 'no_company_address') ?? [];
  const unlisted = (keka.data?.total ?? 0) - (keka.data?.items.length ?? 0);
  const sections: Section[] = [
    {
      title: words.mismatches,
      help: words.mismatchesHelp,
      total: mismatches.length + unlisted,
      entries: mismatches.map((item) => ({
        key: `${item.hrSystemId}:${item.kind}`,
        name: item.kekaName,
        line: KEKA_MISMATCH_WORDS[item.kind],
        rows: [
          { term: words.here, value: <Wrap>{item.personName ?? words.notHere}</Wrap> },
          { term: words.kekaCode, value: <Wrap>{item.kekaCode ?? PEOPLE.noValue}</Wrap> },
          { term: words.kekaEmail, value: <Wrap>{item.kekaEmail ?? PEOPLE.noValue}</Wrap> },
        ],
      })),
    },
    {
      title: words.cannot,
      help: words.cannotHelp,
      total: signIn.data?.cannotSignInTotal ?? 0,
      entries: (signIn.data?.cannotSignIn ?? []).map((person) => ({
        key: person.personId,
        name: person.name,
        line: null,
        rows: [{ term: words.email, value: <Wrap>{person.email}</Wrap> }],
      })),
    },
    {
      title: words.problems,
      help: words.problemsHelp,
      total: signIn.data?.problemsTotal ?? 0,
      entries: (signIn.data?.problems ?? []).map((problem) => ({
        key: `${problem.personId}:${problem.reason}`,
        name: problem.name,
        line: SIGNIN_PROBLEM_WORDS[problem.reason],
        rows: [{ term: words.when, value: formatDate(istDateOf(problem.at)) }],
      })),
    },
  ];

  const total = sections.reduce((sum, section) => sum + section.total, 0);
  if (total === 0) return null;
  const counts = [words.mismatchCount, words.cannotCount, words.problemCount].flatMap((count, i) => {
    const n = sections[i]?.total ?? 0;
    return n === 0 ? [] : [count(n)];
  });
  return (
    <>
      <InlineMessage variant="warning" actions={<Button variant="secondary" onPress={() => setOpen(true)}>{words.open}</Button>}>
        {words.notice(total, counts)}
      </InlineMessage>
      <Drawer title={words.title} description={words.help} tallOnPhone isOpen={isOpen} onOpenChange={setOpen}>
        <div className={styles.sections}>
          {sections
            .filter((section) => section.total > 0)
            .map((section) => (
              <section key={section.title} className={styles.section}>
                <h3 className={styles.sectionTitle}>{section.title}</h3>
                <Muted as="p">{section.help}</Muted>
                <ul className={styles.entries}>
                  {section.entries.map((entry) => (
                    <li key={entry.key} className={styles.entry}>
                      <div className={styles.entryHead}>
                        <Name>{entry.name}</Name>
                        {entry.line === null ? null : <Muted as="p">{entry.line}</Muted>}
                      </div>
                      <SummaryList items={entry.rows} />
                    </li>
                  ))}
                </ul>
                {section.total > section.entries.length && section.entries.length > 0 ? <Muted as="p">{words.more(section.entries.length, section.total)}</Muted> : null}
              </section>
            ))}
        </div>
      </Drawer>
    </>
  );
}
