import type { ReactElement } from 'react';
import { Avatar } from '../Avatar/Avatar.tsx';
import { cx } from '../cx.ts';
import styles from './AvatarStack.module.css';

/** The most avatars shown before the "+N" chip. */
export const AVATAR_STACK_MAX = 3;

export interface AvatarStackProps {
  /** The people, by display name. The first three show; the rest are counted in a "+N" chip. */
  people: readonly string[];
  /** md 32 (default) or lg 40: never smaller, so two initials never clip. */
  size?: 'md' | 'lg';
  /** Names the stack for assistive tech ("Meeting with 4 people"); the avatars alone are decorative. */
  label: string;
  className?: string;
}

/**
 * Overlapping avatars for the places where who they are matters (the people of a meeting): at most three, each in one neutral tint
 * and ringed in white, then a "+N" chip for the rest. Not for a dense grid or a table, where a count says it better.
 */
export function AvatarStack({ people, size = 'md', label, className }: AvatarStackProps): ReactElement {
  const shown = people.slice(0, AVATAR_STACK_MAX);
  const more = people.length - shown.length;
  return (
    <span className={cx(styles.root, className)} data-component="avatar-stack" data-size={size} role="group" aria-label={label}>
      {shown.map((name) => (
        <Avatar key={name} name={name} size={size} tint="neutral" {...(styles.avatar ? { className: styles.avatar } : {})} />
      ))}
      {more > 0 ? <span className={styles.more}>{`+${more}`}</span> : null}
    </span>
  );
}
