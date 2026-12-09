// SCR-01 as an overview of the product: the hero with the sign-in, what is inside, how a quarter runs, who it is for,
// and a quiet second sign-in. The page is plain sections on the shell's tinted canvas; only the hero has controls.
import type { ReactNode } from 'react';
import { Audiences } from './Audiences.tsx';
import { Closing } from './Closing.tsx';
import { Hero } from './Hero.tsx';
import { Modules } from './Modules.tsx';
import { Quarter } from './Quarter.tsx';
import styles from './sections.module.css';

export interface LandingProps {
  /** The hero's sign-in: the provider's button, and on staging the persona picker with it. */
  actions: ReactNode;
  returnTo: string | undefined;
}

export function Landing({ actions, returnTo }: LandingProps): ReactNode {
  return (
    <div className={styles.page}>
      <Hero actions={actions} />
      <Modules />
      <Quarter />
      <Audiences />
      <Closing returnTo={returnTo} />
    </div>
  );
}
