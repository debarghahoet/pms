import { type ReactElement, type ReactNode, useId } from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { cx } from '../cx.ts';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { useHeld } from '../useHeld.ts';
import styles from './Dialog.module.css';

/** Opens a kit Dialog from the Button inside it, as React Aria's own does. */
export { DialogTrigger } from 'react-aria-components';

export interface DialogProps {
  /**
   * confirm: every UX-19 action, an alert dialog; form: a short reason or choice before an action;
   * conflict: a 409 ("This draft was saved from another tab…"), an alert dialog (CMP-16).
   */
  variant: 'confirm' | 'form' | 'conflict';
  /** Names the dialog. For a confirm, the question ("Release 9 ratings?"). */
  title: string;
  /** What will happen and what can't be undone (09 §10.2, 3.3.4). The dialog is described by it. */
  description?: ReactNode;
  /** Fields or other content after the description; not part of the description. */
  children?: ReactNode;
  /**
   * The footer's Buttons: the least destructive first, then the action named as a verb, never "OK"
   * (09 §9.2). `slot="close"` on a Button closes the dialog. In an alert dialog, give the least
   * destructive one `autoFocus` (CMP-16); in a form, the first field.
   */
  actions: ReactNode;
  /** Controlled. Leave these out inside a DialogTrigger, which opens and closes it. */
  isOpen?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  /** Escape cancels (09 §10.3); turn it off while the action runs. */
  isKeyboardDismissDisabled?: boolean;
  className?: string;
}

const ROLE = { confirm: 'alertdialog', form: 'dialog', conflict: 'alertdialog' } as const;

/**
 * CMP-16. A modal dialog on the scrim. React Aria moves focus in, traps it, returns it to the
 * opener, closes on Escape, locks the page's scroll and hides the rest of the page from assistive
 * tech (09 §10.3). It has no close button: it closes by a named button or Escape (11 §9.1).
 */
export function Dialog(props: DialogProps): ReactElement {
  const { variant, className, isOpen, defaultOpen, onOpenChange, isKeyboardDismissDisabled } = props;
  // closed by its page, it leaves showing what it showed (see useHeld)
  const { title, description, children, actions } = useHeld(isOpen !== false, { title: props.title, description: props.description, children: props.children, actions: props.actions });
  const descriptionId = useId();
  return (
    <ModalOverlay
      {...(isOpen !== undefined ? { isOpen } : {})}
      {...(defaultOpen !== undefined ? { defaultOpen } : {})}
      {...(onOpenChange ? { onOpenChange } : {})}
      {...(isKeyboardDismissDisabled !== undefined ? { isKeyboardDismissDisabled } : {})}
      className={cx(styles.overlay)}
    >
      <Modal className={cx(styles.modal)}>
        <AriaDialog
          role={ROLE[variant]}
          {...(description ? { 'aria-describedby': descriptionId } : {})}
          className={cx(styles.surface, className)}
          data-component="dialog"
          data-variant={variant}
        >
          <Heading slot="title" className={cx(styles.title)}>{title}</Heading>
          {/* a tall dialog scrolls here, in the kit's ScrollArea, with its title above and its actions below kept in view */}
          <div className={styles.scroll}>
            <ScrollArea aria-label={title}>
              <div className={styles.content}>
                {description ? <div id={descriptionId} className={styles.description}>{description}</div> : null}
                {children}
              </div>
            </ScrollArea>
          </div>
          <div className={styles.actions}>{actions}</div>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
