import type { ReactElement } from 'react';
import { Button } from '../Button/Button.tsx';
import { cx } from '../cx.ts';
import { EmptyBody, type PlaceholderSpec } from '../Placeholder/Placeholder.tsx';
import { Card, type CardProps } from './Card.tsx';
import styles from './EmptyCard.module.css';

export type EmptyCardProps = PlaceholderSpec & {
  /** The card's title: what would be here. The header is the card's own, so an empty card is the same skeleton as a full one. */
  heading: string;
  /** The definition, as on any card. */
  info?: string;
  /** The header's icon tile (optional, one per card), as on any card. */
  icon?: CardProps['icon'];
  headingLevel?: 2 | 3 | 4;
  /** One muted line, centred: what goes here ("No goals this quarter yet."). Plain words; no heading of its own. */
  message: string;
  /** At most one button, only when the person can fix it ("Add goal"). Quiet, never filled: the page keeps its one main action. */
  action?: { label: string; onPress: () => void };
  /** The height of the row it sits in, so the card keeps it empty, loading or full (`--layout-row-kpi`, `-chart` or `-panel`). Leave it out inside a DashRow, whose row sets the height. */
  height?: 'kpi' | 'chart' | 'panel';
  as?: CardProps['as'];
  className?: string;
};

/**
 * The empty state of a card: the same header and the same height as the card it stands for, with one muted line centred in the body and
 * at most one button. It is a variant of the card skeleton, not a different component (ui-standards 4: Plain; actionable).
 *
 * The body holds a static placeholder of the card's kind with the line centred over it, so an empty card never looks blank. The kind is
 * required (a chart's type, `rows` for a list, `kpi`, or `table` with the table's own columns): a card cannot fall back to another card's ghost.
 *
 * Usage: `<EmptyCard kind="rows" heading="Needs your attention" message="Nothing is waiting for you." height="chart" />`, or with `action={{ label: 'Add goal', onPress }}`.
 */
export function EmptyCard(props: EmptyCardProps): ReactElement {
  const spec: PlaceholderSpec = props.kind === 'table' ? { kind: 'table', columns: props.columns } : { kind: props.kind };
  const { heading, info, icon, headingLevel, message, action, height, as = 'section', className } = props;
  return (
    <Card
      fixed
      as={as}
      heading={heading}
      {...(info === undefined ? {} : { info })}
      {...(icon === undefined ? {} : { icon })}
      {...(headingLevel === undefined ? {} : { headingLevel })}
      className={cx(height === undefined ? undefined : styles[height], className)}
    >
      <div className={styles.empty} data-component="empty-card">
        <EmptyBody {...spec} message={message}>
          {action ? (
            <Button variant="quiet" size="sm" onPress={action.onPress}>
              {action.label}
            </Button>
          ) : null}
        </EmptyBody>
      </div>
    </Card>
  );
}
