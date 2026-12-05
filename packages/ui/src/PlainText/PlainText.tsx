import { Fragment, type ReactElement, type ReactNode } from 'react';
import { cx } from '../cx.ts';
import { Link } from '../Link/Link.tsx';
import styles from './PlainText.module.css';

export type TextBlock = { kind: 'paragraph'; lines: string[] } | { kind: 'list'; items: string[] };

const BULLET = /^[-•]\s+(.*)$/;
const URL = /https:\/\/[^\s<>"]+/g;
const TRAILING = new Set(['.', ',', ';', ':', '!', '?', '\'', '"']);
const PAIRS: Record<string, string> = { ')': '(', ']': '[' };

/**
 * UX-10's parsing rules: a blank line parts paragraphs; a line starting "- " or "• " is a list item, and items in a
 * row make one list; any other line joins its paragraph on a new line. Lines are trimmed; nothing else is read.
 */
export function parsePlainText(text: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n[^\S\n]*\n/)) {
    let current: TextBlock | undefined;
    for (const raw of chunk.split('\n')) {
      const line = raw.trim();
      if (line === '') continue;
      const bullet = BULLET.exec(line);
      if (bullet) {
        if (current?.kind !== 'list') blocks.push((current = { kind: 'list', items: [] }));
        current.items.push(bullet[1] ?? '');
      } else {
        if (current?.kind !== 'paragraph') blocks.push((current = { kind: 'paragraph', lines: [] }));
        current.lines.push(line);
      }
    }
  }
  return blocks;
}

const count = (text: string, char: string): number => text.split(char).length - 1;

/** A URL ends before trailing punctuation, and before a closing bracket it didn't open ("(see https://…)"). */
function trimUrl(url: string): string {
  let end = url.length;
  for (;;) {
    const kept = url.slice(0, end);
    const last = kept.at(-1) ?? '';
    const open = PAIRS[last];
    const unopened = open !== undefined && count(kept, open) < count(kept, last);
    if (!TRAILING.has(last) && !unopened) return kept;
    end -= 1;
  }
}

/** Text nodes with `https://` URLs as links, in the same tab, sending no referrer (08 §7.1). */
function linkify(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of line.matchAll(URL)) {
    const url = trimUrl(match[0]);
    if (url.length <= 'https://'.length) continue;
    if (match.index > at) parts.push(line.slice(at, match.index));
    parts.push(<Link key={match.index} href={url} referrerPolicy="no-referrer">{url}</Link>);
    at = match.index + url.length;
  }
  if (at < line.length) parts.push(line.slice(at));
  return parts;
}

export interface PlainTextProps {
  /** Stored text exactly as the person typed it. Never HTML: it becomes text nodes (UX-10). */
  text: string;
  /** `record` (default): body text on record screens; `compact`: UI text in tables and evidence. */
  variant?: 'record' | 'compact';
  /** What an empty answer says. */
  empty?: string;
  className?: string;
}

/**
 * CMP-52. The one place stored text becomes DOM: paragraphs, bullet lists and `https://` links, built as React
 * text nodes, so no markup in the text is ever read (the security rule). No other formatting, no pasted styles.
 */
export function PlainText({ text, variant = 'record', empty = 'Not answered', className }: PlainTextProps): ReactElement {
  const blocks = parsePlainText(text);
  return (
    <div className={cx(styles.root, className)} data-component="plain-text" data-variant={variant}>
      {blocks.length === 0 ? <p className={styles.empty}>{empty}</p> : null}
      {blocks.map((block, i) =>
        block.kind === 'list' ? (
          <ul key={i} className={styles.list}>
            {block.items.map((item, j) => <li key={j}>{linkify(item)}</li>)}
          </ul>
        ) : (
          <p key={i} className={styles.paragraph}>
            {block.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 ? <br /> : null}
                {linkify(line)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </div>
  );
}
