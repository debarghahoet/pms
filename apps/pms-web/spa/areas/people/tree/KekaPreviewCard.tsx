// What an import would do, and the import. The footer holds the actions, so they stay put while the lists scroll above them.
import type { PilotKekaImportResult, PilotKekaSyncReport } from '@pms/contracts/api';
import { ApiError } from '../../../apiClient.ts';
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

/** A failed check or import in words. When it is Keka that didn't answer (usually its 50 a minute), the card's own say to wait. */
const failedWords = (error: unknown, own: string): string =>
  error instanceof ApiError && error.code === 'UPSTREAM_UNAVAILABLE' ? own : (refusalMessage(error, own) ?? own);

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
  const readFailed = preview.isError ? failedWords(preview.error, W.failed) : null;
  const importFailed = importing.error === null ? null : failedWords(importing.error, W.importFailed);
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

  const said = importFailed !== null || importing.data !== undefined || readFailed !== null || (viewOnly && report !== undefined);
  // one line over the placeholder, when that is all there is to show of the check
  let empty: string | null = null;
  if (outdated?.scope !== undefined) empty = W.savedSince;
  else if (report !== undefined) empty = report.scope.length === 0 ? W.noScope : null;
  else if (readFailed === null) empty = viewOnly ? W.viewOnly : preview.isFetching ? W.checking : W.idle;

  let body: ReactNode = null;
  // filling the card only when nothing is above it: under a message there is no height to fill
  if (empty !== null) body = <KekaEmpty fill={!said} kind="table" columns={PEOPLE_COLUMNS} message={empty} />;
  else if (report !== undefined) body = <KekaReport report={report} showPeople={outdated === null} />;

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
      {empty !== null && !said ? (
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
