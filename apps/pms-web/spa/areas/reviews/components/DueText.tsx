import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { REVIEWS } from '../copy.ts';
import { isOverdue } from '../model.ts';
import { Muted } from './layout.tsx';
import styles from './person.module.css';

/** A due date (YYYY-MM-DD) in words: overdue ones say so, since colour alone would not. */
export function DueText({ due, today, done = false }: { due: string | null; today: string; done?: boolean }): ReactNode {
  if (due === null) return <Muted>{REVIEWS.noDue}</Muted>;
  const late = !done && isOverdue(due, today);
  const words = formatDate(due, { dense: true, today });
  return <span className={late ? styles.late : undefined}>{late ? REVIEWS.overdue(words) : REVIEWS.due(words)}</span>;
}
