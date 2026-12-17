import { type ReactElement, type ReactNode, useEffect } from 'react';
import { Link } from '../Link/Link.tsx';
import styles from './PageHeader.module.css';

export interface PageHeaderProps {
  /** The page's one `h1`: say who and when (09 §9.1), e.g. "Check-in with [person] · Tech growth check-ins · February 2027". */
  title: string;
  /** The document title's page part, when it should be shorter than the h1. " · PMS" is added (09 §10.2, 2.4.2). */
  documentTitle?: string;
  /** What the screen is for, in the reader's words: one muted line under the title (ui-standards 5.8). Static copy, so a skeleton draws it from the first paint. */
  purpose?: string;
  /** "‹ My tasks" (09 W-03): one back link, no breadcrumbs. */
  back?: { href: string; label: string };
  /** The status slot: chips, badges and markers from the screen, so this L2 card imports no L3 one. */
  status?: ReactNode;
  /** One muted line beside the status: the record's date and author, "on behalf of", the programme. */
  meta?: ReactNode;
  /** Reports: a DataStamp (CMP-29). */
  stamp?: ReactNode;
  /** Page-level actions, such as Print. */
  actions?: ReactNode;
  /** Keep the status and meta line's room even when there is none, for a page whose tabs differ in it, so the tab row never moves. */
  reserveMeta?: boolean;
}

/**
 * CMP-28. The page's header: back link, `h1`, status and meta line, stamp, page actions. Its data
 * comes with the page's main response, so it is in the first paint (LS-1). The `h1` takes
 * programmatic focus (`tabIndex={-1}`): a dismissed banner sends focus to it (11 §15.2).
 */
export function PageHeader({ title, documentTitle, purpose, back, status, meta, stamp, actions, reserveMeta = false }: PageHeaderProps): ReactElement {
  const page = documentTitle ?? title;
  useEffect(() => {
    document.title = `${page} · PMS`;
  }, [page]);

  return (
    <header className={styles.root} data-component="page-header">
      {back ? <Link variant="back" href={back.href}>{back.label}</Link> : null}
      <div className={styles.titleRow}>
        {/* the title and its line are one block, so on a narrow screen the actions wrap under both, never between them */}
        <div className={styles.heading}>
          <h1 className={styles.title} tabIndex={-1}>{title}</h1>
          {purpose ? <p className={styles.purpose} data-purpose="">{purpose}</p> : null}
          {status || meta || reserveMeta ? (
            <div className={styles.meta} {...(status || meta ? {} : { 'aria-hidden': true })}>
              {status}
              {meta ? <span className={styles.metaText}>{meta}</span> : null}
            </div>
          ) : null}
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      {stamp}
    </header>
  );
}
