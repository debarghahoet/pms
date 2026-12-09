import type { ReactNode } from 'react';
import { SignInButton } from '../signIn.tsx';
import { CLOSING } from './copy.ts';
import styles from './sections.module.css';

/** A quiet last section that repeats the sign-in, and the footer line. */
export function Closing({ returnTo }: { returnTo: string | undefined }): ReactNode {
  return (
    <>
      <section className={styles.closing} aria-labelledby="landing-closing">
        <div className={styles.closingText}>
          <h2 id="landing-closing" className={styles.closingTitle}>
            {CLOSING.title}
          </h2>
          <p className={styles.text}>{CLOSING.body}</p>
        </div>
        <SignInButton returnTo={returnTo} variant="secondary">
          {CLOSING.action}
        </SignInButton>
      </section>
      <footer className={styles.footer}>{CLOSING.footer}</footer>
    </>
  );
}
