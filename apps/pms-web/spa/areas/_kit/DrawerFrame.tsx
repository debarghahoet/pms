// What fills a form's drawer while the form is not there yet: the same body and footer the form has (the same boxes, so nothing moves
// when it arrives), as bars and held buttons, or as a message with Close. Both sit in a `Drawer` with `fill`.
import { ActionBar, Button, DrawerBody, DrawerFooter, SkeletonBar, StepButtons, type StepButtonLabels, useSkeleton } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import styles from './steps.module.css';

export interface DrawerPendingProps {
  /** Names the scrolling body, as the loaded form's does. */
  label: string;
  /** Why the buttons are held ("Loading the draft"): their reason, read, never a silent disabled button. */
  reason: string;
  /** The primary action's word, held until the form is there. Left out for a form that comes in parts: its send is not in the footer until the last part. */
  action?: string;
  /** The quiet action at the far end, held too. */
  end?: string;
  hint?: string;
  /**
   * For a form that comes in parts: the footer holds Previous, Next and the send in the same slots the form's footer has (`StepButtons`), so the
   * hint and the far end are where they will be when the form arrives. `action` is then the send's word, in the last slot.
   */
  steps?: StepButtonLabels;
  /** The form keeps a line for its autosave status (a draft does; a form sent once does not): so does its loading state. */
  status?: boolean;
}

/** The loading state: a line, a field and a block, as bars, over the footer the form will have, its buttons held. */
export function DrawerPending({ label, reason, action, end, hint, steps, status = false }: DrawerPendingProps): ReactNode {
  const reasonId = useId();
  const skeleton = useSkeleton(true); // the bars show after 300 ms, as every skeleton's do; the boxes are there from the first paint
  return (
    <>
      <DrawerBody label={label}>
        <div className={styles.pending} data-part="drawer-pending" {...skeleton}>
          <VisuallyHidden elementType="span" id={reasonId}>
            {reason}
          </VisuallyHidden>
          <SkeletonBar width="70%" />
          <div className={styles.pendingGroup}>
            <SkeletonBar width="40%" />
            <SkeletonBar width="100%" />
            <SkeletonBar width="100%" />
          </div>
          <div className={styles.pendingGroup}>
            <SkeletonBar width="30%" />
            <SkeletonBar width="100%" />
          </div>
        </div>
      </DrawerBody>
      <DrawerFooter>
        <ActionBar
          position="drawer"
          {...(status ? { status: '' } : {})}
          {...(hint === undefined ? {} : { hint })}
          {...(end === undefined
            ? {}
            : {
                end: (
                  <Button variant="quiet" disabledReasonId={reasonId}>
                    {end}
                  </Button>
                ),
              })}
        >
          {steps !== undefined ? (
            <StepButtons index={0} total={2} labels={steps} onChange={() => undefined} heldReasonId={reasonId}>
              {action === undefined ? undefined : (
                <Button variant="primary" disabledReasonId={reasonId}>
                  {action}
                </Button>
              )}
            </StepButtons>
          ) : action === undefined ? null : (
            <Button variant="primary" disabledReasonId={reasonId}>
              {action}
            </Button>
          )}
        </ActionBar>
      </DrawerFooter>
    </>
  );
}

export interface DrawerNoticeProps {
  label: string;
  /** The message, an `InlineMessage`. */
  children: ReactNode;
  close: string;
  /** As the form's footer: with the line for its autosave status, or without. */
  status?: boolean;
}

/** A message in the body and Close in the footer, in the loaded form's boxes: for a draft that isn't there, isn't the person's, or can't be read. */
export function DrawerNotice({ label, children, close, status = false }: DrawerNoticeProps): ReactNode {
  return (
    <>
      <DrawerBody label={label}>{children}</DrawerBody>
      <DrawerFooter>
        <ActionBar position="drawer" {...(status ? { status: '' } : {})}>
          <Button slot="close">{close}</Button>
        </ActionBar>
      </DrawerFooter>
    </>
  );
}
