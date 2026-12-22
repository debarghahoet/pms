// Keka's top-level departments, ticked where the pilot takes its people from them. Saving makes the pilot's departments exactly the ticks.
import type { PilotKekaSyncReport } from '@pms/contracts/api';
import { Button, Card, Checkbox, CheckboxGroup, InlineMessage, SkeletonBar, toast } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useSaveKekaDepartments } from '../mutations.ts';
import { scopeChanged } from './kekaImportModel.ts';
import { KekaEmpty } from './KekaEmpty.tsx';
import styles from './orgTree.module.css';

const W = PEOPLE.tree.kekaImport.departments;

export interface KekaDepartmentsCardProps {
  report: PilotKekaSyncReport | undefined;
  /** The departments saved since that check, which it doesn't know about. */
  savedScope?: readonly string[] | undefined;
  isReading: boolean;
  viewOnly: boolean;
  onSave: () => void;
}

export function KekaDepartmentsCard({ report, savedScope, isReading, viewOnly, onSave }: KekaDepartmentsCardProps): ReactNode {
  const reasonId = useId();
  // null until a box is pressed: the ticks are then the server's own
  const [ticked, setTicked] = useState<readonly string[] | null>(null);
  const save = useSaveKekaDepartments(() => {
    setTicked(null);
    toast.success(W.saved);
  });
  const saved = savedScope ?? report?.scope.map((department) => department.kekaId) ?? [];
  const selected = ticked ?? saved;
  // not while a check is being read: it would land after the save and not know of it
  const reason = selected.length > 20 ? W.tooMany : !scopeChanged(selected, saved) ? W.unchanged : isReading ? PEOPLE.tree.kekaImport.wait : null;
  const failure = save.error === null ? null : refusalMessage(save.error);

  const footer =
    report === undefined || report.choices.length === 0 ? undefined : (
      <div className={styles.kekaFooter}>
        <Button
          variant="quiet"
          size="sm"
          isPending={save.isPending}
          pendingLabel={W.saving}
          {...(viewOnly ? viewOnlyProps(viewOnly) : reason === null ? {} : { disabledReasonId: reasonId })}
          onPress={() => {
            onSave();
            save.mutate({ kekaDepartmentIds: [...selected] });
          }}
        >
          {W.save}
        </Button>
        {reason === null || viewOnly ? null : (
          <span id={reasonId} className={styles.kekaQuiet}>
            {reason}
          </span>
        )}
      </div>
    );

  const empty = report === undefined && !isReading ? W.idle : report?.choices.length === 0 ? W.none : null;

  return (
    <Card as="section" fixed padding="sm" icon="users" heading={W.heading} info={W.info} footer={footer}>
      {empty !== null && failure === null ? (
        <KekaEmpty fill kind="rows" message={empty} />
      ) : (
        <div className={styles.kekaBody}>
          {failure === null ? null : (
            <InlineMessage variant="error" live>
              {failure}
            </InlineMessage>
          )}
          {empty !== null ? (
            <KekaEmpty kind="rows" message={empty} />
          ) : report === undefined ? (
            <>
              <SkeletonBar width="60%" />
              <SkeletonBar width="45%" />
              <SkeletonBar width="70%" />
            </>
          ) : (
            <CheckboxGroup label={W.group} value={[...selected]} onChange={setTicked}>
              {report.choices.map((choice) => (
                <Checkbox key={choice.kekaId} value={choice.kekaId} label={W.choice(choice.name, choice.working)} />
              ))}
            </CheckboxGroup>
          )}
        </div>
      )}
    </Card>
  );
}
