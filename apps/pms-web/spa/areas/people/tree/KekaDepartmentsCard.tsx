// Keka's top-level departments, ticked where the pilot takes its people from them. Saving makes the pilot's departments exactly the ticks.
import { Button, Card, Checkbox, CheckboxGroup, InlineMessage, SkeletonBar, toast } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useSaveKekaDepartments } from '../mutations.ts';
import type { PilotKekaPreviewReport } from './kekaContract.ts';
import { scopeChanged } from './kekaImportModel.ts';
import styles from './orgTree.module.css';

const W = PEOPLE.tree.kekaImport.departments;

export interface KekaDepartmentsCardProps {
  report: PilotKekaPreviewReport | undefined;
  isReading: boolean;
  viewOnly: boolean;
}

export function KekaDepartmentsCard({ report, isReading, viewOnly }: KekaDepartmentsCardProps): ReactNode {
  const reasonId = useId();
  // null until a box is pressed: the ticks are then the server's own
  const [ticked, setTicked] = useState<readonly string[] | null>(null);
  const save = useSaveKekaDepartments(() => void toast.success(W.saved));
  const saved = report?.scope.map((department) => department.kekaId) ?? [];
  const selected = ticked ?? saved;
  const reason = selected.length > 20 ? W.tooMany : scopeChanged(selected, saved) ? null : W.unchanged;
  const failure = save.error === null ? null : refusalMessage(save.error);

  const footer =
    report === undefined || report.choices.length === 0 ? undefined : (
      <div className={styles.kekaFooter}>
        <Button
          size="sm"
          isPending={save.isPending}
          pendingLabel={W.saving}
          {...(viewOnly ? viewOnlyProps(viewOnly) : reason === null ? {} : { disabledReasonId: reasonId })}
          onPress={() => save.mutate({ kekaDepartmentIds: [...selected] })}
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

  return (
    <Card as="section" fixed padding="sm" icon="users" heading={W.heading} info={W.info} footer={footer}>
      <div className={styles.kekaBody}>
        {failure === null ? null : (
          <InlineMessage variant="error" live>
            {failure}
          </InlineMessage>
        )}
        {report === undefined ? (
          isReading ? (
            <>
              <SkeletonBar width="60%" />
              <SkeletonBar width="45%" />
              <SkeletonBar width="70%" />
            </>
          ) : (
            <p className={styles.kekaQuiet}>{W.idle}</p>
          )
        ) : report.choices.length === 0 ? (
          <p className={styles.kekaQuiet}>{W.none}</p>
        ) : (
          <CheckboxGroup label={W.group} value={[...selected]} onChange={setTicked}>
            {report.choices.map((choice) => (
              <Checkbox key={choice.kekaId} value={choice.kekaId} label={W.choice(choice.name, choice.working)} />
            ))}
          </CheckboxGroup>
        )}
      </div>
    </Card>
  );
}
