import { useEffect, useRef, useState } from 'react';

/** How long the typing must pause before the address changes (and so the list is read again). */
export const SEARCH_DELAY_MS = 250;

/**
 * The text of a search box, which shows at once, and the address that follows it after a pause, so the list is read once
 * for a word and not once for each letter. A change from elsewhere (Clear filters, Back) replaces what is typed; a
 * letter typed while the address settles is never taken back.
 */
export function useSearchText(q: string, onSearch: (q: string | undefined) => void): [string, (text: string) => void] {
  const [text, setText] = useState(q);
  const latest = useRef(onSearch); // new on each render: the timer calls the latest, and is not restarted by it
  latest.current = onSearch;
  // what the address was last set to from here
  const sent = useRef(q);
  useEffect(() => {
    if (q === sent.current) return;
    sent.current = q;
    setText(q);
  }, [q]);
  useEffect(() => {
    const wanted = text.trim();
    if (wanted === sent.current) return undefined;
    const timer = setTimeout(() => {
      sent.current = wanted;
      latest.current(wanted === '' ? undefined : wanted);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return [text, setText];
}
