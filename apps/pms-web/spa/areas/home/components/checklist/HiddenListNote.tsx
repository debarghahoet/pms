// What remains of the getting-started card once its list is hidden: one line and the button that brings it back.
import { Button } from '@pms/ui';
import type { ReactNode, Ref } from 'react';
import { viewOnlyProps } from '../../../../shared/viewAs/index.ts';
import { HOME_PAGE } from '../../copy.ts';
import styles from './checklist.module.css';

export interface HiddenListNoteProps {
  onShow: () => void;
  /** Showing a list is a write: disabled, with the reason, while an admin views as someone. */
  viewOnly: boolean;
  /** On the button, so focus can move to it when the card it replaces goes. */
  showRef?: Ref<HTMLButtonElement>;
}

export function HiddenListNote({ onShow, viewOnly, showRef }: HiddenListNoteProps): ReactNode {
  return (
    <div className={styles.hiddenNote}>
      <span>{HOME_PAGE.gettingStarted.hidden}</span>
      <Button variant="quiet" {...viewOnlyProps(viewOnly)} {...(showRef === undefined ? {} : { ref: showRef })} onPress={onShow}>
        {HOME_PAGE.gettingStarted.show}
      </Button>
    </div>
  );
}
