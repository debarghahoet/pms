// The pilot's notice over the admin table that Keka and this list disagree somewhere, and the list behind it. Only HR admins see it,
// and nothing here blocks anyone. With nothing open there is nothing on the page; the route reads it with the page (people/area.ts).
import type { PilotKekaMismatch } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, type SummaryItem, SummaryList } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { PRODUCT } from '../../../routing/product.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { Block } from '../components/frames.tsx';
import { Muted, Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import { KEKA_MISMATCH_WORDS } from '../kekaMismatchWords.ts';
import { pilotKekaMismatchesQuery } from '../queries.ts';

function itemRows(item: PilotKekaMismatch): SummaryItem[] {
  const words = PEOPLE.admin.mismatches;
  return [
    { term: words.here, value: <Wrap>{item.personName ?? words.notHere}</Wrap> },
    { term: words.kekaCode, value: <Wrap>{item.kekaCode ?? PEOPLE.noValue}</Wrap> },
    { term: words.kekaEmail, value: <Wrap>{item.kekaEmail ?? PEOPLE.noValue}</Wrap> },
  ];
}

export function KekaMismatches(): ReactNode {
  const { api } = useWorkspace();
  const read = useQuery({ ...pilotKekaMismatchesQuery(api), enabled: PRODUCT === 'pilot', retry: false });
  const [isOpen, setOpen] = useState(false);
  if (read.data === undefined || read.data.total === 0) return null;
  const { items, total } = read.data;
  const words = PEOPLE.admin.mismatches;
  return (
    <>
      <InlineMessage variant="warning" actions={<Button variant="secondary" onPress={() => setOpen(true)}>{words.open}</Button>}>
        {words.notice(total)}
      </InlineMessage>
      <Drawer title={words.title} description={words.help} tallOnPhone isOpen={isOpen} onOpenChange={setOpen}>
        {items.map((item) => (
          <Block key={`${item.hrSystemId}:${item.kind}`} title={item.kekaName} level={3}>
            <Muted as="p">{KEKA_MISMATCH_WORDS[item.kind]}</Muted>
            <SummaryList items={itemRows(item)} />
          </Block>
        ))}
        {total > items.length ? <Muted as="p">{words.more(items.length, total)}</Muted> : null}
      </Drawer>
    </>
  );
}
