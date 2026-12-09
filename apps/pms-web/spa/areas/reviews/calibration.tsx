// Calibration (admins): every review of a cycle with its proposed and final grade, the distribution of grades against what
// the scale expects, the grid of performance against potential, and the drawer (`?person=`) where a final grade and
// potential are set with a note. The header's one primary action publishes the grades.
import {
  WS_REVIEW_LIMITS,
  WS_REVIEWS_ENDPOINTS,
  type WsReviewCalibration,
  type WsReviewCalibrationRow,
  type WsReviewCycles,
  type WsReviewPotential,
} from '@pms/contracts/api';
import { Kpi } from '../_kit/Kpi.tsx';
import { BarChart, Button, DataTable, type DataTableColumn, Delta, Dialog, Drawer, InlineMessage, Link, PlainText, ProgressBar, Radio, RadioGroup, Select, SelectItem, SkeletonBar, StatusChip, SummaryList, TextArea, Toolbar, cx, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { type ReactNode, useRef, useState } from 'react';
import { ApiError } from '../../apiClient.ts';
import { CardGrid, PageEmpty, PageError, Section } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { REVIEWS } from './copy.ts';
import { bandOf, labelOf, percentOf, reviewHref, reviewsHref, type ReviewsSearch, type ReviewsTab } from './model.ts';
import { GradeChip, PersonCell, ReviewsFrame } from './parts.tsx';
import { reviewQuery } from './queries.ts';
import styles from './reviews.module.css';

const C = REVIEWS.calibration;
const POTENTIALS: readonly WsReviewPotential[] = ['low', 'medium', 'high'];
/** A bar's colour by the grade's band; the grade's name is always beside it. */
const BAND_TONE_BAR = { high: 'positive', medium: 'accent', low: 'warning' } as const;

export interface CalibrationTabProps {
  data: { cycles: WsReviewCycles; calibration: WsReviewCalibration | null };
  outOfDate: boolean;
  tabs: readonly ReviewsTab[];
  search: ReviewsSearch;
}

export function CalibrationTab({ data, outOfDate, tabs, search }: CalibrationTabProps): ReactNode {
  const router = useRouter();
  const viewOnly = useViewOnly();
  const details = useSearchOverlay('person');
  const lastPerson = useRef(details.value);
  if (details.value !== undefined) lastPerson.current = details.value;
  const [publishing, setPublishing] = useState(false);
  const { calibration } = data;
  const go = (to: string): void => void router.navigate({ href: to });
  const started = data.cycles.items.filter((cycle) => cycle.state !== 'draft');

  const publish = useWrite(
    (client, _unused: undefined, idempotencyKey) =>
      client.request(WS_REVIEWS_ENDPOINTS['API-289'], { params: { id: calibration?.cycle.id ?? '' }, body: { from: 'calibration' }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews'], ['home']],
      onDone: (answer) => {
        setPublishing(false);
        toast.success(REVIEWS.cycles.advance.calibration.done(answer.published));
      },
    },
  );

  if (calibration === null) {
    return (
      <ReviewsFrame tabs={tabs} current="calibration">
        {outOfDate ? <PageError variant="warning" /> : null}
        <PageEmpty
          title={C.empty.title}
          action={
            <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewsHref({}, { tab: 'cycles' }))}>
              {C.empty.action}
            </Button>
          }
        >
          {C.empty.body}
        </PageEmpty>
      </ReviewsFrame>
    );
  }

  const { cycle } = calibration;
  const scale = cycle.gradeScale;
  const others = calibration.rows.filter((row) => !row.own);
  const graded = others.filter((row) => row.finalGrade !== null).length;
  const promotion = others.filter((row) => row.promotionRecommended).length;
  const shown = search.show === 'todo' ? calibration.rows.filter((row) => row.finalGrade === null && !row.own) : calibration.rows;
  const reasonId = 'calibration-publish-reason';
  const canPublish = cycle.state === 'calibration';

  const action = canPublish ? (
    <Button variant="primary" data-tour="reviews.primary" onPress={() => setPublishing(true)} {...(graded === 0 ? { disabledReasonId: reasonId } : viewOnlyProps(viewOnly))}>
      {C.publish}
    </Button>
  ) : null;

  const cells: Record<string, (row: WsReviewCalibrationRow) => ReactNode> = {
    person: (row) => <PersonCell name={row.subject.displayName} line={row.subject.designation} />,
    manager: (row) => row.manager?.displayName ?? <span className={styles.muted}>{C.table.noManager}</span>,
    proposed: (row) =>
      row.own ? (
        <span className={styles.muted}>{C.table.held}</span>
      ) : (
        <span className={styles.tight}>
          <GradeChip label={labelOf(scale, row.proposedGrade)} band={bandOf(scale, row.proposedGrade)} />
          {row.proposedPotential ? <span className={styles.muted}>{REVIEWS.potential[row.proposedPotential]}</span> : null}
        </span>
      ),
    final: (row) =>
      row.own ? null : (
        <span className={styles.tight}>
          {row.finalGrade === null ? <span className={styles.muted}>{C.table.noGradeYet}</span> : <GradeChip label={labelOf(scale, row.finalGrade)} band={bandOf(scale, row.finalGrade)} />}
          {row.finalPotential ? <span className={styles.muted}>{REVIEWS.potential[row.finalPotential]}</span> : null}
        </span>
      ),
    promotion: (row) => (row.promotionRecommended ? <StatusChip tone="info">{C.table.recommended}</StatusChip> : <span className={styles.muted}>{REVIEWS.none}</span>),
  };
  const columns: DataTableColumn<WsReviewCalibrationRow>[] = [
    { id: 'person', header: C.table.columns.person, width: '26%', cell: cells.person ?? (() => null) },
    { id: 'manager', header: C.table.columns.manager, width: '18%', cell: cells.manager ?? (() => null) },
    { id: 'proposed', header: C.table.columns.proposed, width: '20%', cell: cells.proposed ?? (() => null) },
    { id: 'final', header: C.table.columns.final, width: '20%', cell: cells.final ?? (() => null) },
    { id: 'promotion', header: C.table.columns.promotion, width: '16%', cell: cells.promotion ?? (() => null) },
  ];

  const distributionRows = calibration.distribution;
  const chartData = calibration.rated === 0 ? [] : distributionRows.map((row) => ({ label: row.label, value: row.current, valueText: C.distribution.valueText(row.current, row.expected), tone: BAND_TONE_BAR[row.band] }));
  return (
    <ReviewsFrame tabs={tabs} current="calibration" actions={action}>
      {outOfDate ? <PageError variant="warning" /> : null}
      {graded === 0 && canPublish ? (
        <span id={reasonId} className={styles.muted}>
          {REVIEWS.cycles.advance.nothingToPublish}
        </span>
      ) : null}
      <Toolbar aria-label={C.filtersLabel}>
        {started.length > 1 ? (
          <Select<{ id: string; name: string }>
            className={cx(styles.filter)}
            label={C.cycle}
            items={started.map((c) => ({ id: c.id, name: `${c.name} (${REVIEWS.stage[c.state]})` }))}
            value={cycle.id}
            onChange={(key) => go(reviewsHref({ tab: 'calibration' }, { cycle: String(key) }))}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
        ) : null}
        <Select<{ id: string; name: string }>
          className={cx(styles.filter)}
          label={REVIEWS.team.show}
          items={[
            { id: 'all', name: C.table.filter.all },
            { id: 'todo', name: C.table.filter.todo },
          ]}
          value={search.show ?? 'all'}
          onChange={(key) => go(reviewsHref({ ...search, tab: 'calibration' }, { show: key === 'todo' ? 'todo' : undefined }))}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      </Toolbar>

      <CardGrid columns={3} dense>
        <Kpi
          label={C.tiles.rated}
          value={calibration.rated}
          unit={C.tiles.ofPeople(others.length)}
          meter={{ value: percentOf(calibration.rated, others.length), label: C.tiles.rated }}
          helper={C.tiles.share(percentOf(calibration.rated, others.length))}
        />
        <Kpi
          label={C.tiles.withoutFinal}
          value={calibration.withoutFinal}
          tone={calibration.withoutFinal > 0 && canPublish ? 'warning' : 'neutral'}
          helper={calibration.withoutFinal === 0 ? C.tiles.allSet : canPublish ? C.tiles.toSettle : C.tiles.stillToGrade(calibration.withoutFinal)}
          {...(calibration.withoutFinal === 0 ? {} : { href: reviewsHref({ ...search, tab: 'calibration' }, { show: 'todo' }), linkText: C.tiles.show })}
        />
        <Kpi
          label={C.tiles.promotion}
          value={promotion}
          unit={C.tiles.ofPeople(others.length)}
          helper={C.tiles.share(percentOf(promotion, others.length))}
        />
      </CardGrid>

      <div className={styles.panel}>
        <Section title={C.distribution.heading} note={C.distribution.note}>
          <div className={styles.stack}>
            <BarChart
              label={C.distribution.chart}
              data={chartData}
              emptyText={C.distribution.empty}
            />
            <DataTable
              caption={C.distribution.caption}
              density="compact"
              rows={distributionRows}
              rowKey={(row) => row.key}
              columns={[
                { id: 'grade', header: C.distribution.columns.grade, width: '28%', cell: (row) => row.label },
                { id: 'proposed', header: C.distribution.columns.proposed, align: 'end', cell: (row) => <span className={styles.numbers}>{row.proposed}</span> },
                { id: 'final', header: C.distribution.columns.final, align: 'end', cell: (row) => <span className={styles.numbers}>{row.final}</span> },
                { id: 'actual', header: C.distribution.columns.actual, align: 'end', cell: (row) => <span className={styles.numbers}>{row.current}</span> },
                { id: 'expected', header: C.distribution.columns.expected, align: 'end', cell: (row) => (row.expected === null ? C.distribution.noExpected : <span className={styles.numbers}>{`${row.expected} (${row.expectedShare ?? 0}%)`}</span>) },
                {
                  id: 'difference',
                  header: C.distribution.columns.difference,
                  align: 'end',
                  cell: (row) => (row.expected === null ? REVIEWS.none : <Delta value={row.current - row.expected} goodDirection="none" />),
                },
              ]}
            />
          </div>
        </Section>

        <Section title={C.grid.heading} note={C.grid.note}>
          <div className={styles.stack}>
            <div className={styles.grid} role="group" aria-label={C.grid.caption}>
              <span className={cx(styles.axis, styles.corner)} />
              {POTENTIALS.map((potential) => (
                <span key={potential} className={cx(styles.axis, styles.axisColumn)}>{`${C.grid.potential}: ${REVIEWS.potentialShort[potential]}`}</span>
              ))}
              {(['high', 'medium', 'low'] as const).map((band) => (
                <GridRow key={band} band={band} calibration={calibration} search={search} />
              ))}
            </div>
            {calibration.unplaced > 0 ? <p className={styles.note}>{C.grid.unplaced(calibration.unplaced)}</p> : null}
          </div>
        </Section>
      </div>

      <Section title={C.table.heading} note={C.table.note} tour="reviews.list">
        <DataTable
          caption={C.caption}
          columns={columns}
          rows={shown}
          rowKey={(row) => row.id}
          rowHref={(row) => reviewsHref(search, { tab: 'calibration', cycle: cycle.id, person: row.id })}
          empty={
            <PageEmpty title={REVIEWS.team.noMatch.title} level={3} action={<Button onPress={() => go(reviewsHref({ ...search, tab: 'calibration', show: undefined }, {}))}>{REVIEWS.team.noMatch.action}</Button>}>
              {C.tiles.allSet}
            </PageEmpty>
          }
        />
      </Section>

      {/* one form for each person: opening another person starts from that person's own grade and note, never the last one's edits */}
      <CalibrateDrawer key={lastPerson.current ?? 'none'} id={details.value} shownId={lastPerson.current} calibration={calibration} viewOnly={viewOnly} onOpenChange={details.onOpenChange} onClose={details.close} />

      <Dialog
        variant="confirm"
        title={REVIEWS.cycles.advance.calibration.title(cycle.name)}
        description={REVIEWS.cycles.advance.calibration.body(graded, calibration.withoutFinal)}
        isOpen={publishing}
        onOpenChange={setPublishing}
        isKeyboardDismissDisabled={publish.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {REVIEWS.cycles.advance.cancel}
            </Button>
            <Button variant="primary" isPending={publish.isPending} pendingLabel={REVIEWS.cycles.advance.working} onPress={() => publish.mutate(undefined)} {...viewOnlyProps(viewOnly)}>
              {C.publish}
            </Button>
          </>
        }
      >
        {writeMessage(publish.error) ? (
          <InlineMessage variant="error" live>
            {writeMessage(publish.error)}
          </InlineMessage>
        ) : null}
      </Dialog>
    </ReviewsFrame>
  );
}

/** One band's row of the grid: its heading, then a cell for each potential, low to high. */
function GridRow({ band, calibration, search }: { band: 'high' | 'medium' | 'low'; calibration: WsReviewCalibration; search: ReviewsSearch }): ReactNode {
  return (
    <>
      <span className={cx(styles.axis, styles.axisRow)}>{`${C.grid.performance}: ${REVIEWS.band[band]}`}</span>
      {POTENTIALS.map((potential) => {
        const cell = calibration.grid.find((c) => c.band === band && c.potential === potential);
        const people = cell?.people ?? [];
        return (
          <div key={potential} className={styles.cell} role="group" aria-label={C.grid.cell(REVIEWS.band[band], REVIEWS.potentialShort[potential], people.length)} data-filled={people.length > 0}>
            <span className={styles.cellCount}>{people.length}</span>
            {people.length === 0 ? (
              <span className={styles.muted}>{C.grid.emptyCell}</span>
            ) : (
              <ul className={styles.names} role="list">
                {people.map((person) => (
                  <li key={person.id}>
                    <Link href={reviewsHref(search, { tab: 'calibration', cycle: calibration.cycle.id, person: person.id })}>{person.displayName}</Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </>
  );
}

interface DrawerProps {
  /** The review's id from the URL, or undefined while closed. */
  id: string | undefined;
  /** The review the drawer shows: `id`, or the last one while it slides away. */
  shownId: string | undefined;
  calibration: WsReviewCalibration;
  viewOnly: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onClose: () => void;
}

function CalibrateDrawer({ id, shownId, calibration, viewOnly, onOpenChange, onClose }: DrawerProps): ReactNode {
  const { api } = useWorkspace();
  const row = calibration.rows.find((r) => r.id === shownId);
  const read = useQuery({ ...reviewQuery(api, shownId ?? ''), enabled: shownId !== undefined && row !== undefined && !row.own });
  const detail = read.data;
  const [grade, setGrade] = useState<string | null>(null);
  const [potential, setPotential] = useState<WsReviewPotential | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ grade?: string | undefined; potential?: string | undefined; note?: string | undefined }>({});

  const finalGrade = grade ?? detail?.finalGrade ?? detail?.proposedGrade ?? null;
  const finalPotential = potential ?? detail?.finalPotential ?? detail?.proposedPotential ?? null;
  const noteText = note ?? detail?.calibrationNote ?? '';

  const save = useWrite(
    (client, body: { finalGrade: string; finalPotential: WsReviewPotential; note: string }, idempotencyKey) =>
      client.request(WS_REVIEWS_ENDPOINTS['API-285'], { params: { id: shownId ?? '' }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews'], ['home']],
      onDone: () => {
        toast.success(C.drawer.saved);
        setGrade(null);
        setPotential(null);
        setNote(null);
        onClose();
      },
    },
  );

  const editable = calibration.canCalibrate && row !== undefined && !row.own;
  const submit = (): void => {
    const noteTooLong = [...noteText].length > WS_REVIEW_LIMITS.note;
    const found = {
      ...(finalGrade === null ? { grade: C.drawer.gradeRequired } : {}),
      ...(finalPotential === null ? { potential: C.drawer.potentialRequired } : {}),
      ...(noteTooLong ? { note: REVIEWS.review.tooLong('1,000') } : {}),
    };
    setErrors(found);
    if (finalGrade !== null && finalPotential !== null && !noteTooLong) save.mutate({ finalGrade, finalPotential, note: noteText });
  };
  const missing = read.error instanceof ApiError && read.error.kind === 'rejected' && (read.error.code === 'NOT_FOUND' || read.error.code === 'FORBIDDEN');
  const refused = invalidFields(save.error);
  const message = writeMessage(save.error);

  let body: ReactNode;
  if (row === undefined) {
    body = <InlineMessage variant="info">{C.drawer.missing}</InlineMessage>;
  } else if (row.own) {
    body = <InlineMessage variant="info">{C.drawer.own}</InlineMessage>;
  } else if (read.isError && detail === undefined) {
    body = missing ? (
      <InlineMessage variant="info">{C.drawer.missing}</InlineMessage>
    ) : (
      <InlineMessage variant="error" actions={<Button size="sm" onPress={() => void read.refetch()}>{REVIEWS.tryAgain}</Button>}>
        {C.drawer.failed}
      </InlineMessage>
    );
  } else {
    const scale = calibration.cycle.gradeScale;
    body = (
      <div className={styles.drawerBody}>
        <SummaryList
          items={[
            { term: C.drawer.suggested, value: detail ? (detail.self ? <GradeChip label={labelOf(scale, detail.self.suggestedGrade)} band={bandOf(scale, detail.self.suggestedGrade)} /> : C.drawer.selfNone) : <SkeletonBar width="40%" /> },
            { term: C.drawer.proposed, value: detail ? <GradeChip label={labelOf(scale, detail.proposedGrade)} band={bandOf(scale, detail.proposedGrade)} /> : <SkeletonBar width="40%" /> },
            { term: C.drawer.proposedPotential, value: detail ? (detail.proposedPotential ? REVIEWS.potential[detail.proposedPotential] : REVIEWS.none) : <SkeletonBar width="30%" /> },
            { term: C.drawer.promotion, value: detail ? (detail.promotion?.recommended ? (detail.promotion.note === '' ? C.table.recommended : detail.promotion.note) : REVIEWS.none) : <SkeletonBar width="50%" /> },
          ]}
        />
        <section className={styles.tight} aria-labelledby="calibrate-manager">
          <h3 id="calibrate-manager" className={styles.heading}>{C.drawer.manager}</h3>
          {detail ? detail.assessment ? <PlainText text={detail.assessment.comments} variant="compact" /> : <p className={styles.note}>{C.drawer.managerNone}</p> : <SkeletonBar width="80%" />}
        </section>
        <section className={styles.tight} aria-labelledby="calibrate-goals">
          <h3 id="calibrate-goals" className={styles.heading}>{C.drawer.goals}</h3>
          {detail ? (
            detail.context.goals.averageProgress === null ? (
              <p className={styles.note}>{C.drawer.goalsNone}</p>
            ) : (
              <ProgressBar label={REVIEWS.review.context.goals.average} value={detail.context.goals.averageProgress} />
            )
          ) : (
            <SkeletonBar width="60%" />
          )}
        </section>
        {editable ? (
          <section className={styles.stack} aria-labelledby="calibrate-form">
            <h3 id="calibrate-form" className={styles.heading}>{C.drawer.form}</h3>
            <RadioGroup
              label={C.drawer.finalGrade}
              value={finalGrade ?? ''}
              onChange={(value) => {
                setGrade(value);
                setErrors((current) => ({ ...current, grade: undefined }));
              }}
              layout="stacked"
              {...(errors.grade ? { errorMessage: errors.grade } : refused.includes('finalGrade') ? { errorMessage: C.drawer.gradeRequired } : {})}
            >
              {scale.map((g) => (
                <Radio key={g.key} value={g.key} description={g.description}>
                  {g.label}
                </Radio>
              ))}
            </RadioGroup>
            <RadioGroup
              label={C.drawer.finalPotential}
              value={finalPotential ?? ''}
              onChange={(value) => {
                setPotential(value === 'low' || value === 'medium' || value === 'high' ? value : null);
                setErrors((current) => ({ ...current, potential: undefined }));
              }}
              layout="inline"
              {...(errors.potential ? { errorMessage: errors.potential } : {})}
            >
              {POTENTIALS.map((p) => (
                <Radio key={p} value={p}>
                  {REVIEWS.potentialShort[p]}
                </Radio>
              ))}
            </RadioGroup>
            <TextArea
              label={C.drawer.note}
              description={C.drawer.noteHelp}
              value={noteText}
              onChange={(value) => {
                setNote(value);
                setErrors((current) => ({ ...current, note: undefined }));
              }}
              {...(errors.note ? { errorMessage: errors.note } : refused.includes('note') ? { errorMessage: REVIEWS.review.tooLong('1,000') } : {})}
            />
            {message ? (
              <InlineMessage variant="error" live>
                {message}
              </InlineMessage>
            ) : null}
          </section>
        ) : (
          <InlineMessage variant="info">{C.drawer.locked}</InlineMessage>
        )}
        <Link variant="standalone" href={reviewHref(shownId ?? '')} goTo>
          {C.drawer.full}
        </Link>
      </div>
    );
  }

  return (
    <Drawer
      title={row ? C.drawer.title(row.subject.displayName) : C.drawer.missing}
      description={row?.subject.designation ?? undefined}
      isOpen={id !== undefined}
      onOpenChange={onOpenChange}
      isDismissable={!save.isPending}
      isKeyboardDismissDisabled={save.isPending}
      footer={
        <>
          <Button slot="close">{C.drawer.cancel}</Button>
          {editable ? (
            <Button variant="primary" isPending={save.isPending} pendingLabel={C.drawer.saving} onPress={submit} {...viewOnlyProps(viewOnly)}>
              {C.drawer.save}
            </Button>
          ) : null}
        </>
      }
    >
      {body}
    </Drawer>
  );
}
