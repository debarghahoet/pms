import type { ReactElement } from 'react';
import { cx } from '../cx.ts';
import styles from './Avatar.module.css';

export interface AvatarProps {
  /** The person's display name: the initials come from it. */
  name: string;
  /** sm 24 (rows, chips), md 32 (default, and the one for headers: ui-standards 2), lg 40 (only the large avatar stack). */
  size?: 'sm' | 'md' | 'lg';
  /**
   * An accessible name. Leave it out when the name is written beside the avatar (the usual case):
   * the avatar is then decorative and hidden from assistive tech.
   */
  label?: string;
  className?: string;
}

/** Up to two initials: the first letters of the first and last words that start with a letter ("Tech Engineer 01" is TE, not T0). Empty for a blank name. */
export function initialsOf(name: string): string {
  const all = name.trim().split(/\s+/).filter(Boolean);
  const lettered = all.filter((word) => /^\p{L}/u.test(word));
  const words = lettered.length > 0 ? lettered : all;
  const first = words[0];
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  const letter = (word: string | undefined): string => (word ? (Array.from(word)[0] ?? '') : '');
  return (letter(first) + letter(last)).toLocaleUpperCase();
}

/** A person's initials in a round box of a fixed size, on one neutral fill whatever the name: colour is for status, never for people. No image, so nothing loads late. */
export function Avatar({ name, size = 'md', label, className }: AvatarProps): ReactElement {
  return (
    <span
      className={cx(styles.root, className)}
      data-component="avatar"
      data-size={size}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {initialsOf(name)}
    </span>
  );
}
