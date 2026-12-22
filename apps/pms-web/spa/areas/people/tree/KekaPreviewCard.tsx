// What an import would do, and the import. The footer holds the actions, so they stay put while the lists scroll above them.
import type { PilotKekaImportResult, PilotKekaSyncReport } from '@pms/contracts/api';
import { Button, Card, InlineMessage } from '@pms/ui';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useId } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { hasImportWork, importCount } from './kekaImportModel.ts';
import { KekaReport, KekaResult } from './KekaReport.tsx';
import styles from './orgTree.module.css';

const W = PEOPLE.tree.kekaImport;

export interface KekaPreviewCardProps {
  preview: UseQueryResult<PilotKekaSyncReport>;
  importing: UseMutationResult<PilotKekaImportResult, Error, void>;
  viewOnly: boolean;
  onCheck: () => void;
}

export function KekaPreviewCard({ preview, importing, viewOnly, onCheck }: KekaPreviewCardProps): ReactNode {
  const reasonId = useId();
  const report = preview.data;
  const count = report === undefined ? 0 : importCount(report);
  const ready = report !== undefined && hasImportWork(report);
  const readFailed = preview.isError ? (refusalMessage(preview.error, W.failed) ?? W.failed) : null;
  const importFailed = importing.error === null ? null : (refusalMessage(importing.error, W.importFailed) ?? W.importFailed);

  const footer = (
    <div className={styles.kekaFooter}>
      <Button
        variant="primary"
        size="sm"
        isPending={importing.isPending}
        pendingLabel={W.importing}
        {...(viewOnly ? viewOnlyProps(viewOnly) : ready ? {} : { disabledReasonId: reasonId })}
        onPress={() => importing.mutate()}
      >
        {W.import(count)}
      </Button>
      <Button
        variant={report === undefined ? 'secondary' : 'quiet'}
        size="sm"
        isPending={preview.isFetching}
        pendingLabel={W.checking}
        {...viewOnlyProps(viewOnly)}
        onPress={onCheck}
      >
        {report === undefined ? W.check : W.checkAgain}
      </Button>
      {!ready && !viewOnly ? (
        <span id={reasonId} className={styles.kekaQuiet}>
          {report === undefined ? W.checkFirst : W.nothing}
        </span>
      ) : null}
    </div>
  );

  return (
    <Card as="section" fixed padding="sm" icon="cycle" heading={W.heading} info={W.info} footer={footer}>
      <div className={styles.kekaBody}>
        {importFailed === null ? null : (
          <InlineMessage variant="error" live>
            {importFailed}
          </InlineMessage>
        )}
        {importing.data === undefined ? null : <KekaResult result={importing.data} />}
        {readFailed === null ? null : (
          <InlineMessage variant="error" live>
            {report === undefined ? readFailed : W.stale}
          </InlineMessage>
        )}
        {viewOnly ? <p className={styles.kekaQuiet}>{W.viewOnly}</p> : null}
        {report !== undefined ? (
          <KekaReport report={report} />
        ) : viewOnly || readFailed !== null ? null : (
          <p className={styles.kekaQuiet}>{preview.isFetching ? W.checking : W.idle}</p>
        )}
      </div>
    </Card>
  );
}
