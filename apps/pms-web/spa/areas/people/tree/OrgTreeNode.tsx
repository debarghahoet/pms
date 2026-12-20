import type { PilotOrgMemberNode, PilotOrgUnitNode, PilotOverrideField } from '@pms/contracts/api';
import { Button, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import styles from './orgTree.module.css';

export interface OrgTreeNodeProps {
  member: PilotOrgMemberNode;
  childrenByManager: ReadonlyMap<string, readonly PilotOrgMemberNode[]>;
  podById: ReadonlyMap<string, PilotOrgUnitNode>;
  canManage: boolean;
  onAssign: (member: PilotOrgMemberNode) => void;
  onSlash: (member: PilotOrgMemberNode) => void;
  onResetOverride: (personId: string, field: PilotOverrideField, applyKeka: boolean) => void;
}

export function OrgTreeNode({ member, childrenByManager, podById, canManage, onAssign, onSlash, onResetOverride }: OrgTreeNodeProps): ReactNode {
  const words = PEOPLE.tree;
  const kids = childrenByManager.get(member.personId) ?? [];
  const pod = member.podId === null ? undefined : podById.get(member.podId);

  return (
    <div className={styles.nodeWrap}>
      <div className={styles.nodeCard}>
        <div className={styles.nodeInfo}>
          <div className={styles.nodeTitleRow}>
            <span className={styles.nodeName}>{member.displayName}</span>
            {member.isDepartmentHead ? <StatusChip family="progress">{words.departmentHead}</StatusChip> : null}
            {member.position ? <StatusChip>{member.position.name}</StatusChip> : null}
            {pod ? <StatusChip>{pod.name}</StatusChip> : null}
            {member.hasKekaLink ? <StatusChip family="good">{words.kekaLinked}</StatusChip> : null}
            {member.overrides.length > 0 ? <StatusChip family="attention">{words.overrideBadge(member.overrides.length)}</StatusChip> : null}
          </div>
          <div className={styles.nodeSub}>
            {[member.designation, member.directReportCount > 0 ? words.reportsCount(member.directReportCount) : null].filter(Boolean).join(' · ')}
          </div>
          {canManage && member.overrides.length > 0 ? (
            <div className={styles.overrideList}>
              {member.overrides.map((ovr) => (
                <span key={ovr.field} className={styles.overrideItem}>
                  <StatusChip family="attention">{ovr.field}</StatusChip>
                  {ovr.kekaValue !== null ? <span className={styles.nodeSub}>{words.overrideKekaSeen(ovr.kekaValue)}</span> : null}
                  <Button variant="quiet" onPress={() => onResetOverride(member.personId, ovr.field, ovr.kekaValue !== null)}>
                    {words.resetOverride}
                  </Button>
                </span>
              ))}
            </div>
          ) : null}
        </div>
        {canManage ? (
          <div className={styles.nodeActions}>
            <Button variant="secondary" onPress={() => onAssign(member)}>
              {words.assign}
            </Button>
            <Button variant="quiet" onPress={() => onSlash(member)}>
              {words.slash}
            </Button>
          </div>
        ) : null}
      </div>
      {kids.length > 0 ? (
        <div className={styles.children}>
          {kids.map((child) => (
            <OrgTreeNode
              key={child.personId}
              member={child}
              childrenByManager={childrenByManager}
              podById={podById}
              canManage={canManage}
              onAssign={onAssign}
              onSlash={onSlash}
              onResetOverride={onResetOverride}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
