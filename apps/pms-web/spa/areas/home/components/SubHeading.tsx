// The small heading above a list inside a card ("Up next"). A real h3, so the page's outline reads Home, the card (h2),
// then its list; the look is the muted help text.
import type { ReactNode } from 'react';
import text from './text.module.css';

export function SubHeading({ children }: { children: ReactNode }): ReactNode {
  return <h3 className={text.subheading}>{children}</h3>;
}
