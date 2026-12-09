import type { ReactElement } from 'react';
import {
  Button as AriaButton, Text, UNSTABLE_Toast as AriaToast, UNSTABLE_ToastQueue as ToastQueue, UNSTABLE_ToastRegion as AriaToastRegion,
} from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon, type IconName } from '../Icon/Icon.tsx';
import { announce } from '../LiveAnnouncer/LiveAnnouncer.tsx';
import '../motion.css';
import { Tooltip } from '../Tooltip/Tooltip.tsx';
import styles from './Toast.module.css';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastOptions {
  /** One more short sentence under the title. */
  description?: string;
  /** How long it shows, in ms. TOAST_DURATION_MS by default; the timer waits while the pointer or focus is on a toast. */
  duration?: number;
}

/** The close button's name and tooltip. */
const CLOSE = 'Close';

/** A toast leaves by itself after this long (about five seconds). */
export const TOAST_DURATION_MS = 5000;
/** At most this many show at once. The newest show; an older one comes back when a newer one leaves. */
export const TOAST_LIMIT = 3;

interface Content {
  tone: ToastTone;
  title: string;
  description?: string;
}

/** Below this width toasts come from the top edge; from it, from the bottom (Toast.module.css). */
const FROM_TOP_QUERY = '(width < 600px)';
const arrivesFromTop = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(FROM_TOP_QUERY).matches;

// never colour alone: each tone has its own shape beside the words
const SHAPE = { success: 'check-circle', info: 'info', error: 'error' } as const satisfies Record<ToastTone, IconName>;

/** `--motion-fast` as the page has it now: 120 ms, or 0 under reduced motion (and where tokens.css is not loaded). */
function exitMs(): number {
  const value = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion-fast'));
  return Number.isFinite(value) ? value : 0;
}

/**
 * The library removes a closed toast at once, with no leaving state. This holds the removal for the
 * length of the exit, and marks the toasts that are going so the CSS can fade them. Only the paint
 * is held: the queue has already let go of the toast, and a toast added meanwhile shows at once.
 */
function holdForExit(update: () => void, action: 'add' | 'remove' | 'clear'): void {
  if (action !== 'remove' || typeof document === 'undefined') {
    update();
    return;
  }
  const staying = new Set(queue.visibleToasts.map((item) => item.key));
  const going = [...document.querySelectorAll<HTMLElement>('[data-component="toast"]')].filter((el) => !staying.has(el.dataset['key'] ?? ''));
  const ms = going.length > 0 ? exitMs() : 0;
  if (ms <= 0) {
    update();
    return;
  }
  for (const el of going) el.setAttribute('data-exiting', 'true');
  setTimeout(update, ms);
}

// One queue for the app, outside React: `toast` needs no provider and works from a mutation's callback.
const queue: ToastQueue<Content> = new ToastQueue<Content>({ maxVisibleToasts: TOAST_LIMIT, wrapUpdate: holdForExit });

function show(tone: ToastTone, title: string, options: ToastOptions = {}): string {
  const { description, duration = TOAST_DURATION_MS } = options;
  // One voice, polite, through the kit's live region, which exists before the words do and stays audible
  // over a dialog or drawer. The toast itself is not a live region, so nothing is said twice or assertively.
  announce(description ? `${title}. ${description}` : title);
  return queue.add({ tone, title, ...(description ? { description } : {}) }, { timeout: duration });
}

/**
 * Shows a brief confirmation that does not block the page. Call it after the thing has happened
 * ("Goal saved"), from anywhere; mount one `<ToastRegion />` in the shell. Each call returns the
 * toast's key. A toast is never the only place its information is: an error that needs an answer
 * belongs beside the field or in a dialog.
 */
export const toast = {
  success: (title: string, options?: ToastOptions): string => show('success', title, options),
  info: (title: string, options?: ToastOptions): string => show('info', title, options),
  error: (title: string, options?: ToastOptions): string => show('error', title, options),
  /** Closes one toast by the key its call returned. */
  dismiss: (key: string): void => queue.close(key),
  /** Closes every toast, shown or waiting (sign-out, and tests). */
  clear: (): void => queue.clear(),
};

export interface ToastRegionProps {
  /** The landmark's name. "Notifications" by default. */
  label?: string;
  className?: string;
}

/**
 * Where toasts show: mount it once, in the shell. Bottom right, above the notice bar and a form's action bar, at
 * 600 px and wider (so never over a page header's actions or a panel's header); across the top below that. It
 * renders nothing while there are no toasts. React Aria makes it a landmark (F6 reaches it), keeps
 * it usable over a modal, pauses every timer while the pointer or focus is inside, and puts focus
 * back when a focused toast leaves.
 */
export function ToastRegion({ label = 'Notifications', className }: ToastRegionProps): ReactElement {
  return (
    <AriaToastRegion queue={queue} aria-label={label} className={cx(styles.region, className)} data-component="toast-region">
      {({ toast: item }) => (
        <AriaToast
          toast={item}
          className={cx(styles.toast)}
          data-component="toast"
          data-tone={item.content.tone}
          data-key={item.key}
          data-motion={arrivesFromTop() ? 'drop' : 'rise'}
        >
          <Icon name={SHAPE[item.content.tone]} className={cx(styles.shape)} />
          <div className={styles.words}>
            <Text slot="title" className={cx(styles.title)}>{item.content.title}</Text>
            {/* always there, so the toast's aria-describedby resolves; empty, it takes no room */}
            <Text slot="description" className={cx(styles.description)}>{item.content.description ?? ''}</Text>
          </div>
          <Tooltip content={CLOSE} placement="bottom">
            <AriaButton slot="close" aria-label={CLOSE} className={cx(styles.close)}>
              <Icon name="cross" size="sm" />
            </AriaButton>
          </Tooltip>
        </AriaToast>
      )}
    </AriaToastRegion>
  );
}
