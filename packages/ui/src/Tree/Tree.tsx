import { type ReactElement, type ReactNode, useId, useRef } from 'react';
import {
  Button as AriaButton,
  Collection,
  Tree as AriaTree,
  TreeItem as AriaTreeItem,
  TreeItemContent,
  useDragAndDrop,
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
  /** In a tree with `onRowDrop`: this row has a drag handle. No effect in any other tree. */
  draggable?: boolean;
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
  /**
   * Opts the tree into drag and drop: a `draggable` row, taken by its handle (pointer, touch, keyboard or screen reader), can be
   * dropped onto another row. Rows are never reordered. Absent, the tree has no drag at all. The caller confirms what a drop means.
   */
  onRowDrop?: (draggedId: string, targetId: string) => void;
  /** Which rows accept the dragged one. Any other row by default. */
  canDrop?: (draggedId: string, targetId: string) => boolean;
  className?: string;
}

function renderNode(node: TreeNode, drags: boolean): ReactElement {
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
            {/* React Aria wants a drag button on every row of a tree that drags: a row that cannot has one that is disabled and not there */}
            {drags && !node.draggable ? <AriaButton slot="drag" isDisabled className={cx(styles.noHandle)} /> : null}
            {node.trailing === undefined && !(drags && node.draggable) ? null : (
              <span className={styles.trailing}>
                {drags && node.draggable ? <AriaButton slot="drag" className={cx(styles.handle)} data-component="tree-drag-handle"><Icon name="grip" /></AriaButton> : null}
                {node.trailing}
              </span>
            )}
          </div>
        )}
      </TreeItemContent>
      <Collection items={node.children ?? []} dependencies={[drags]}>{(child: TreeNode) => renderNode(child, drags)}</Collection>
    </AriaTreeItem>
  );
}

/**
 * An expandable hierarchy of rows on React Aria's Tree (a single-column treegrid): Up and Down move
 * between rows, Right expands or enters, Left collapses or goes to the parent, Home and End jump,
 * typing a name finds it. Expansion is controlled. Rows are not selectable. With `onRowDrop`, rows can be dragged onto rows.
 */
export function Tree({ label, nodes, expandedKeys, onExpandedChange, empty, lines = 1, onRowDrop, canDrop, className }: TreeProps): ReactElement {
  const drags = onRowDrop !== undefined;
  // a drag type of this tree's own: nothing from another tree, the page or the desktop is a row here
  const type = `application/x-tree-row-${useId().replace(/\W/g, '')}`;
  // React Aria asks whether a row accepts the drop without saying what is dragged, so it is held from the drag's start to its end
  const dragged = useRef<string | null>(null);
  const { dragAndDropHooks } = useDragAndDrop(
    drags
      ? {
          // only the handle starts a drag: a row is a link, and pressing or swiping one must stay that
          pointerDragSource: 'handle',
          getItems: (keys) => [...keys].map((key) => ({ [type]: String(key) })),
          acceptedDragTypes: [type],
          onDragStart: ({ keys }) => {
            const [key] = keys;
            dragged.current = key === undefined ? null : String(key);
          },
          onDragEnd: () => {
            dragged.current = null;
          },
          getDropOperation: (target) => {
            const from = dragged.current;
            if (from === null || target.type !== 'item' || target.dropPosition !== 'on') return 'cancel';
            const to = String(target.key);
            return to !== from && (canDrop?.(from, to) ?? true) ? 'move' : 'cancel';
          },
          onItemDrop: ({ target }) => {
            if (dragged.current !== null) onRowDrop(dragged.current, String(target.key));
          },
        }
      : {},
  );
  return (
    <AriaTree
      // React Aria's drag state hooks cannot come and go on a mounted tree (view-only can turn on at any time)
      key={drags ? 'drags' : 'still'}
      {...(drags ? { dragAndDropHooks } : {})}
      dependencies={[drags]}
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
      {(node: TreeNode) => renderNode(node, drags)}
    </AriaTree>
  );
}
