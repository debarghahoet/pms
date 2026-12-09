// A review's calibration drawer, opened by `?person=`: what the person and their manager said, and for an admin in
// calibration the form that sets the final grade and potential with a note. The admin's own review is held back and says whose
// it is to set. The tab keys it by the person, so each starts from that person's own grade and note, never the last one's edits.
import type { WsReviewCalibration } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useLastShown } from '../components/useLastShown.ts';
import { Stack } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { reviewHref } from '../model.ts';
import { isMissingRead, useReviewRead } from '../queries.ts';
import { CalibrateFields } from './CalibrateFields.tsx';
import { CalibrateSummary } from './CalibrateSummary.tsx';
import { useCalibrationForm } from './useCalibrationForm.ts';

const D = REVIEWS.calibration.drawer;

export interface CalibrateDrawerProps {
  /** The review's id from the URL, or undefined while closed. */
  id: string | undefined;
  calibration: WsReviewCalibration;
  onOpenChange: (isOpen: boolean) => void;
  onClose: () => void;
}

export function CalibrateDrawer({ id, calibration, onOpenChange, onClose }: CalibrateDrawerProps): ReactNode {
  const viewOnly = useViewOnly();
  const shownId = useLastShown(id);
  const row = calibration.rows.find((r) => r.id === shownId);
  const read = useReviewRead(shownId, row !== undefined && !row.own);
  const detail = read.data;
  const form = useCalibrationForm(shownId, detail, onClose);
  const editable = calibration.canCalibrate && row !== undefined && !row.own;

  let body: ReactNode;
  if (row === undefined) {
    body = <InlineMessage variant="info">{D.missing}</InlineMessage>;
  } else if (row.own) {
    body = <InlineMessage variant="info">{D.own}</InlineMessage>;
  } else if (read.isError && detail === undefined) {
    body = isMissingRead(read.error) ? (
      <InlineMessage variant="info">{D.missing}</InlineMessage>
    ) : (
      <InlineMessage variant="error" actions={<Button size="sm" onPress={() => void read.refetch()}>{REVIEWS.tryAgain}</Button>}>
        {D.failed}
      </InlineMessage>
    );
  } else {
    const scale = calibration.cycle.gradeScale;
    body = (
      <Stack gap="section">
        <CalibrateSummary detail={detail} scale={scale} />
        {editable ? (
          <CalibrateFields scale={scale} values={form.values} errors={form.errors} onGrade={form.setGrade} onPotential={form.setPotential} onNote={form.setNote} message={form.message} />
        ) : (
          <InlineMessage variant="info">{D.locked}</InlineMessage>
        )}
        <Link variant="standalone" href={reviewHref(shownId ?? '')} goTo>
          {D.full}
        </Link>
      </Stack>
    );
  }

  return (
    <Drawer
      title={row ? D.title(row.subject.displayName) : D.missing}
      description={row?.subject.designation ?? undefined}
      isOpen={id !== undefined}
      onOpenChange={onOpenChange}
      isDismissable={!form.isPending}
      isKeyboardDismissDisabled={form.isPending}
      footer={
        <>
          <Button slot="close">{D.cancel}</Button>
          {editable ? (
            <Button variant="primary" isPending={form.isPending} pendingLabel={D.saving} onPress={form.submit} {...viewOnlyProps(viewOnly)}>
              {D.save}
            </Button>
          ) : null}
        </>
      }
    >
      {body}
    </Drawer>
  );
}
