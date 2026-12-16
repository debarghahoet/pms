import { type ReactElement, type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';
import { Button as AriaButton, Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { cx } from '../cx.ts';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { Icon } from '../Icon/Icon.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import { useHeld } from '../useHeld.ts';
import styles from './Drawer.module.css';

/** The drawer's scrolling body: the kit's ScrollArea, padded as a card. Drawer draws it; a form that fills the drawer draws it too. */
export function DrawerBody({ label, children }: { label: string; children?: ReactNode }): ReactElement {
  return (
    <div className={styles.body}>
      <ScrollArea aria-label={label}>
        <div className={styles.content}>{children}</div>
      </ScrollArea>
    </div>
  );
}

/** The drawer's footer, which stays in view under the body. */
export function DrawerFooter({ children }: { children?: ReactNode }): ReactElement {
  return <div className={styles.footer}>{children}</div>;
}

export interface DrawerProps {
  /** Names the drawer: what it shows or edits ("Reach 500 sign-ups", "Add a person"). */
  title: string;
  /** One or two muted sentences under the title. The drawer is described by them. */
  description?: ReactNode;
  /** The scrollable body: details, or a form's fields. */
  children?: ReactNode;
  /**
   * The actions, which stay in view under the scrolling body: the least destructive Button first,
   * then the action named as a verb. `slot="close"` on a Button closes the drawer.
   */
  footer?: ReactNode;
  /**
   * md: about 480 px (default); lg: about 720 px, for a form with two columns; full: the whole width less a strip of the page (a card's
   * expanded chart or table: Card's `expand`). Below 600 px all are a bottom sheet.
   */
  size?: 'md' | 'lg' | 'full';
  /** Controlled, so a page can tie it to the URL. Leave both out inside a DialogTrigger, which opens and closes it. */
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  /**
   * The children bring their own body and footer (a `FormShell` with `layout="drawer"`, whose form holds the scrolling body and the actions, so
   * the form's submit stays in the form). `footer` is then unused.
   */
  fill?: boolean;
  /** A press on the scrim closes it. On by default; turn it off for a form that would lose what was typed. */
  isDismissable?: boolean;
  /** Escape closes it; turn that off while an action runs. */
  isKeyboardDismissDisabled?: boolean;
  /** The close button's name. "Close" by default. */
  closeLabel?: string;
  /**
   * For a drawer whose content arrives after it opens (a goal, a request): below 600 px the sheet is always at its tallest instead of as tall as
   * what it holds, so it does not grow when the content comes. From 600 px a panel is the full height already.
   */
  tallOnPhone?: boolean;
  className?: string;
}

/**
 * When the drawer opens and nothing inside it has taken focus (a field with autoFocus does), focus moves to its title, not to the panel:
 * the screen reader reads the title and the keyboard's next Tab reaches the first control, and the panel's edge never draws a ring.
 */
function useTitleFocus(): RefObject<HTMLHeadingElement | null> {
  const title = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    const node = title.current;
    const surface = node?.closest('[data-component="drawer"]');
    const active = document.activeElement;
    if (node && surface && (active === surface || !surface.contains(active))) node.focus({ preventScroll: true });
  }, []);
  return title;
}

/**
 * A modal panel over the page, for details and forms that should not cost the person their place.
 * From the right at 600 px and wider, a bottom sheet below that. React Aria moves focus in, traps
 * it, returns it to the opener, locks the page's scroll and hides the page from assistive tech;
 * Escape, the close button and (unless turned off) the scrim close it. It slides and fades by
 * transform and opacity alone, and leaves quicker than it arrives.
 */
export function Drawer(props: DrawerProps): ReactElement {
  const { size = 'md', fill = false, isOpen, onOpenChange, isDismissable = true, isKeyboardDismissDisabled, closeLabel = 'Close', tallOnPhone = false, className } = props;
  // closed by its page, it leaves showing what it showed: a page that empties its content as it closes does not make the panel slide out blank
  const { title, description, children, footer } = useHeld(isOpen !== false, { title: props.title, description: props.description, children: props.children, footer: props.footer });
  const descriptionId = useId();
  const titleRef = useTitleFocus();
  return (
    <ModalOverlay
      {...(isOpen !== undefined ? { isOpen } : {})}
      {...(onOpenChange ? { onOpenChange } : {})}
      {...(isKeyboardDismissDisabled !== undefined ? { isKeyboardDismissDisabled } : {})}
      isDismissable={isDismissable}
      className={cx(styles.overlay)}
    >
      <Modal className={cx(styles.modal, size === 'lg' && styles.lg, size === 'full' && styles.full)} {...(tallOnPhone ? { 'data-tall': '' } : {})}>
        <AriaDialog
          {...(description ? { 'aria-describedby': descriptionId } : {})}
          className={cx(styles.surface, className)}
          data-component="drawer"
          data-size={size}
        >
          <div className={styles.header}>
            <div className={styles.titles}>
              <Heading slot="title" ref={titleRef} tabIndex={-1} className={cx(styles.title)}>{title}</Heading>
              {description ? <div id={descriptionId} className={styles.description}>{description}</div> : null}
            </div>
            <Tooltip content={closeLabel} placement="bottom">
              <AriaButton slot="close" aria-label={closeLabel} className={cx(styles.close)}>
                <Icon name="cross" />
              </AriaButton>
            </Tooltip>
          </div>
          {fill ? (
            children
          ) : (
            <>
              <DrawerBody label={title}>{children}</DrawerBody>
              {footer ? <DrawerFooter>{footer}</DrawerFooter> : null}
            </>
          )}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
