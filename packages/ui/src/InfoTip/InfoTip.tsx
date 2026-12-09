import { type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './InfoTip.module.css';

export interface InfoTipProps {
  /** The definition: one or two plain sentences saying what the number or chart means. It is the tooltip's text and the button's description. */
  children: string;
  /** The button's name: "About Goal progress". Say what it is about, so a list of them reads clearly. */
  label: string;
  className?: string;
}

/**
 * The info icon after a card's or a tile's title (ui-standards 4, "Component anatomy"): an icon button whose tooltip holds the
 * definition, so no subtitle line is needed. Hover and keyboard focus open the tooltip, as for any icon button; a press opens it
 * too, which is how a touch screen reaches it, and it closes on Escape, on a press elsewhere or when focus leaves. The
 * definition is also the button's accessible description whether or not the tooltip is open, so a screen reader hears it with the name.
 */
export function InfoTip({ children, label, className }: InfoTipProps): ReactElement {
  const descriptionId = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  // a press elsewhere closes a tooltip a touch opened (nothing else would: there is no hover to leave)
  useEffect(() => {
    if (!open) return undefined;
    const away = (event: PointerEvent): void => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <span ref={root} className={cx(styles.root, className)} data-component="info-tip">
      <Tooltip content={children} placement="bottom" isOpen={open} onOpenChange={setOpen}>
        <Button variant="quiet" size="sm" shape="icon" aria-label={label} aria-describedby={descriptionId} className={cx(styles.button)} onPress={() => setOpen(true)}>
          <Icon name="info" size="sm" />
        </Button>
      </Tooltip>
      {/* referenced by aria-describedby, so it is read as the description and not found twice in a screen reader's page */}
      <span id={descriptionId} hidden>
        {children}
      </span>
    </span>
  );
}
