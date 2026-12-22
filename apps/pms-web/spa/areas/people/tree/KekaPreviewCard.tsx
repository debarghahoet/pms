// What an import would do, and the import. The footer holds the actions, so they stay put while the lists scroll above them.
import type { PilotKekaImportResult, PilotKekaSyncReport } from '@pms/contracts/api';
import type { KekaChange } from '../mutations.ts';
import { Button, Card, InlineMessage } from '@pms/ui';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useId } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { hasImportWork, importCount } from './kekaImportModel.ts';
import { KekaEmpty } from './KekaEmpty.tsx';
import { KekaReport, KekaResult, PEOPLE_COLUMNS } from './KekaReport.tsx';
import styles from './orgTree.module.css';

const W = PEOPLE.tree.kekaImport;

export interface KekaPreviewCardProps {
  preview: UseQueryResult<PilotKekaSyncReport>;
  /** What was written since the check on screen, or null while it is current. */
  outdated: KekaChange | null;
  importing: UseMutationResult<PilotKekaImportResult, Error, void>;
  viewOnly: boolean;
  onCheck: () => void;
}

export function KekaPreviewCard({ preview, outdated, importing, viewOnly, onCheck }: KekaPreviewCardProps): ReactNode {
  const reasonId = useId();
  const report = preview.data;
  const readFailed = preview.isError ? (refusalMessage(preview.error, W.failed) ?? W.failed) : null;
  const importFailed = importing.error === null ? null : (refusalMessage(importing.error, W.importFailed) ?? W.importFailed);
  // an import is pressed only against a current check: never one being read, written over, or that failed
  const behind = outdated !== null || preview.isError || importFailed !== null;
  const count = report === undefined || outdated !== null ? 0 : importCount(report);
  const held = report === undefined ? W.checkFirst : preview.isFetching ? W.wait : behind ? W.checkAgainFirst : hasImportWork(report) ? null : W.nothing;

  const footer = (
    <div className={styles.kekaFooter}>
      <Button
        variant="quiet"
        size="sm"
        isPending={importing.isPending}
        pendingLabel={W.importing}
        {...(viewOnly ? viewOnlyProps(viewOnly) : held === null ? {} : { disabledReasonId: reasonId })}
        onPress={() => importing.mutate()}
      >
        {W.import(count)}
      </Button>
      <Button variant="quiet" size="sm" isPending={preview.isFetching} pendingLabel={W.checking} {...viewOnlyProps(viewOnly)} onPress={onCheck}>
        {report === undefined ? W.check : W.checkAgain}
      </Button>
      {held !== null && !viewOnly && !importing.isPending ? (
        <span id={reasonId} className={styles.kekaQuiet}>
          {held}
        </span>
      ) : null}
    </div>
  );

  let body: ReactNode = null;
  if (outdated?.scope !== undefined) body = <KekaEmpty fill kind="table" columns={PEOPLE_COLUMNS} message={W.savedSince} />;
  else if (report !== undefined) body = <KekaReport report={report} showPeople={outdated === null} />;
  else if (readFailed === null) body = <KekaEmpty fill kind="table" columns={PEOPLE_COLUMNS} message={viewOnly ? W.viewOnly : preview.isFetching ? W.checking : W.idle} />;

  const messages = (
    <>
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
      {viewOnly && report !== undefined ? <p className={styles.kekaQuiet}>{W.viewOnly}</p> : null}
    </>
  );

  return (
    <Card as="section" fixed padding="sm" icon="cycle" heading={W.heading} info={W.info} footer={footer}>
      {report === undefined && readFailed === null && importFailed === null ? (
        body
      ) : (
        <div className={styles.kekaBody}>
          {messages}
          {body}
        </div>
      )}
    </Card>
  );
}
