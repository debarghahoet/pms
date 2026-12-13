import type { ReactElement, ReactNode } from 'react';
import {
  Button as AriaButton,
  Collection,
  Tree as AriaTree,
  TreeItem as AriaTreeItem,
  TreeItemContent,
} from 'react-aria-components';
import { cx } from '../cx.ts';
import { Icon } from '../Icon/Icon.tsx';
import styles from './Tree.module.css';

export interface TreeNode {
  /** Unique in the whole tree: the key in `expandedKeys`. */
  id: string;
  /** The row's plain name: what a screen reader says and what typing ahead matches. */
  textValue: string;
  /** The label slot. Defaults to `textValue`. */
  label?: ReactNode;
  /** The trailing slot, at the row's end: progress, a status chip, an owner. */
  trailing?: ReactNode;
  /** Makes the row a link to its page; Enter or a click follows it through the app's router. */
  href?: string;
  /** Child rows, shown while this row's id is in `expandedKeys`. */
  children?: readonly TreeNode[];
}

export interface TreeProps {
  /** Names the tree for assistive tech ("Objectives"). */
  label: string;
  nodes: readonly TreeNode[];
  /** Controlled: the ids of the rows whose children show. */
  expandedKeys: ReadonlySet<string>;
  /** Called with the next set when a row is expanded or collapsed (its toggle, or Right and Left arrow). */
  onExpandedChange: (keys: Set<string>) => void;
  /** Shown when there are no nodes (an EmptyState, or a sentence). */
  empty?: ReactNode;
  /** Lines in a row: 1 (44 high, the default) or 2 (56 high, a name and a quiet line). Every row is the same, so the list reads evenly (ui-standards 4, List row). */
  lines?: 1 | 2;
  className?: string;
}

function renderNode(node: TreeNode): ReactElement {
  return (
    <AriaTreeItem
      key={node.id}
      id={node.id}
      textValue={node.textValue}
      className={cx(styles.item)}
      data-component="tree-item"
      {...(node.href ? { href: node.href } : {})}
    >
      <TreeItemContent>
        {({ hasChildItems, isExpanded }) => (
          <div className={styles.row}>
            {/* the toggle's cell is in every row, so labels of one level line up (no shift on expand) */}
            <span className={styles.toggleCell}>
              {hasChildItems ? (
                <AriaButton slot="chevron" className={cx(styles.toggle)}>
                  <Icon name="chevron" direction={isExpanded ? 'down' : 'right'} />
                </AriaButton>
              ) : null}
            </span>
            <span className={styles.label}>{node.label ?? node.textValue}</span>
            {node.trailing === undefined ? null : <span className={styles.trailing}>{node.trailing}</span>}
          </div>
        )}
      </TreeItemContent>
      <Collection items={node.children ?? []}>{renderNode}</Collection>
    </AriaTreeItem>
  );
}

/**
 * An expandable hierarchy of rows on React Aria's Tree (a single-column treegrid): Up and Down move
 * between rows, Right expands or enters, Left collapses or goes to the parent, Home and End jump,
 * typing a name finds it. Expansion is controlled. Rows are not selectable.
 */
export function Tree({ label, nodes, expandedKeys, onExpandedChange, empty, lines = 1, className }: TreeProps): ReactElement {
  return (
    <AriaTree
      aria-label={label}
      items={nodes}
      expandedKeys={expandedKeys}
      onExpandedChange={(keys) => onExpandedChange(new Set([...keys].map(String)))}
      selectionMode="none"
      keyboardNavigationBehavior="tab"
      {...(empty === undefined ? {} : { renderEmptyState: () => <div className={styles.empty}>{empty}</div> })}
      className={cx(styles.root, className)}
      data-component="tree"
      data-lines={lines}
    >
      {renderNode}
    </AriaTree>
  );
}
