import type { ReactElement } from 'react';
import { cx } from '../cx.ts';
import styles from './Avatar.module.css';

export interface AvatarProps {
  /** The person's display name: the initials and the tint come from it. */
  name: string;
  /** sm 24 (rows, chips), md 32 (default), lg 40 (headers). */
  size?: 'sm' | 'md' | 'lg';
  /** `neutral`: one grey tint for every person, where the colours would only be noise (a stack of avatars). `name` (default): a tint from the name. */
  tint?: 'name' | 'neutral';
  /**
   * An accessible name. Leave it out when the name is written beside the avatar (the usual case):
   * the avatar is then decorative and hidden from assistive tech.
   */
  label?: string;
  className?: string;
}

/** How many tints the stylesheet has. */
export const AVATAR_TINTS = 4;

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

/** The same name always gets the same tint (0 to AVATAR_TINTS - 1), whatever its case or spacing. */
export function tintOf(name: string): number {
  let hash = 0;
  for (const char of name.trim().toLocaleLowerCase()) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  return hash % AVATAR_TINTS;
}

/** A person's initials in a round, tinted box of a fixed size. No image, so nothing loads late. */
export function Avatar({ name, size = 'md', tint = 'name', label, className }: AvatarProps): ReactElement {
  return (
    <span
      className={cx(styles.root, className)}
      data-component="avatar"
      data-size={size}
      data-tint={tint === 'neutral' ? 0 : tintOf(name)}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {initialsOf(name)}
    </span>
  );
}
