// Performance against potential as a three by three grid in one card: a column for each potential, a row for each performance band,
// and in each cell only how many people sit there and a calm name for the cell (the share is said to assistive technology, not drawn). A fuller cell is a slightly
// stronger tint of the one accent hue (three steps; empty is the neutral track), and always has its number. Every cell is a button
// that opens the people in it in a side panel (`?cell=`); the arrow keys move between cells and Enter opens one.
import { sharesOf, type WsReviewBand, type WsReviewCalibration, type WsReviewPotential } from '@pms/contracts/api';
import { Card, ChartLegend, cx } from '@pms/ui';
import { type KeyboardEvent, type ReactNode, useRef } from 'react';
import { Button as CellButton } from 'react-aria-components';
import { downloadCsv } from '../../_kit/csv.ts';
import { REVIEWS } from '../copy.ts';
import styles from './calibration.module.css';

const G = REVIEWS.calibration.grid;
export const BANDS: readonly WsReviewBand[] = ['high', 'medium', 'low'];
export const POTENTIALS: readonly WsReviewPotential[] = ['low', 'medium', 'high'];

/**
 * What a cell means, in three zones: good (strong performance with potential, or rising), steady (the diagonal: an expert, the core, early
 * promise) and attention (the rest). Colour only echoes it: the cell's name and the legend say it in words.
 */
export type Zone = 'good' | 'steady' | 'attention';
const ZONES: Readonly<Record<WsReviewBand, Readonly<Record<WsReviewPotential, Zone>>>> = {
  high: { low: 'steady', medium: 'good', high: 'good' },
  medium: { low: 'attention', medium: 'steady', high: 'good' },
  low: { low: 'attention', medium: 'attention', high: 'steady' },
};
export const zoneOf = (band: WsReviewBand, potential: WsReviewPotential): Zone => ZONES[band][potential];

/** The id a cell has in the address: `high-medium` (band, then potential). */
export const cellId = (band: WsReviewBand, potential: WsReviewPotential): string => `${band}-${potential}`;

export interface PotentialGridProps {
  calibration: WsReviewCalibration;
  /** Opens a cell's people (the address's `cell`). */
  onOpen: (cell: string) => void;
}

export function PotentialGrid({ calibration, onOpen }: PotentialGridProps): ReactNode {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const peopleIn = (band: WsReviewBand, potential: WsReviewPotential): readonly string[] =>
    (calibration.grid.find((cell) => cell.band === band && cell.potential === potential)?.people ?? []).map((person) => person.displayName);
  const placed = calibration.grid.reduce((all, cell) => all + cell.people.length, 0);
  const total = calibration.rows.filter((row) => !row.own).length;
  // the nine shares are said together, so they add to 100 (largest remainder), never 101 from rounding each cell on its own
  const shares = sharesOf([...BANDS.flatMap((band) => POTENTIALS.map((potential) => peopleIn(band, potential).length)), Math.max(0, total - placed)]);

  const move = (event: KeyboardEvent<HTMLDivElement>): void => {
    const at = refs.current.findIndex((node) => node === document.activeElement);
    if (at < 0) return;
    const row = Math.floor(at / 3);
    const col = at % 3;
    const next = event.key === 'ArrowRight' ? (col < 2 ? at + 1 : at) : event.key === 'ArrowLeft' ? (col > 0 ? at - 1 : at) : event.key === 'ArrowDown' ? (row < 2 ? at + 3 : at) : event.key === 'ArrowUp' ? (row > 0 ? at - 3 : at) : null;
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
  };

  return (
    <Card
      as="section"
      fixed
      icon="grid"
      heading={G.heading}
      footer={
        <ChartLegend
          // nobody on the grid: nothing is coloured to explain
          items={placed === 0 ? [] : [
            { label: G.zones.good, tone: 'good' },
            { label: G.zones.steady, tone: 'steady' },
            { label: G.zones.attention, tone: 'attention' },
          ]}
        />
      }
      more={{
        label: G.more,
        items: [
          {
            id: 'csv',
            label: G.download,
            onAction: () =>
              downloadCsv('performance-and-potential.csv', [
                [G.performance, G.potential, G.count, G.peopleList],
                ...BANDS.flatMap((band) => POTENTIALS.map((potential) => [REVIEWS.band[band], REVIEWS.potentialShort[potential], peopleIn(band, potential).length, peopleIn(band, potential).join('; ')])),
              ]),
          },
        ],
      }}
    >
      <div className={styles.matrix} role="group" aria-label={G.caption} onKeyDown={move}>
        <span className={styles.potentialTitle} aria-hidden="true">{G.potential}</span>
        <span className={styles.performanceTitle} aria-hidden="true">{G.axis}</span>
        <span className={styles.corner} aria-hidden="true" />
        {POTENTIALS.map((potential) => (
          <span key={potential} className={styles.colHead} aria-hidden="true">
            {REVIEWS.potentialShort[potential]}
          </span>
        ))}
        {BANDS.map((band, r) => (
          <div key={band} className={styles.matrixRow}>
            <span className={styles.rowHead} aria-hidden="true">{REVIEWS.band[band]}</span>
            {POTENTIALS.map((potential, c) => {
              const count = peopleIn(band, potential).length;
              const name = G.names[band][potential];
              const index = r * 3 + c;
              const share = shares[index] ?? 0;
              return (
                <CellButton
                  key={potential}
                  ref={(node) => {
                    refs.current[index] = node;
                    // one stop in the grid for the tab key; the arrow keys move between cells
                    if (node !== null && !node.hasAttribute('data-roved')) {
                      node.setAttribute('data-roved', '');
                      node.setAttribute('tabindex', index === 0 ? '0' : '-1');
                    }
                  }}
                  className={cx(styles.cell)}
                  data-zone={zoneOf(band, potential)}
                  {...(count === 0 ? { 'data-empty': '' } : {})}
                  aria-label={G.cellLabel(name, count, share)}
                  onFocus={() => {
                    for (const [i, node] of refs.current.entries()) node?.setAttribute('tabindex', i === index ? '0' : '-1');
                  }}
                  onPress={() => onOpen(cellId(band, potential))}
                >
                  <span className={styles.count}>{count}</span>
                  {/* the space is in the markup, not on screen: the button's text reads "5 Core", the start of its name (WCAG 2.5.3) */}
                  {' '}
                  <span className={styles.cellName}>{name}</span>
                </CellButton>
              );
            })}
          </div>
        ))}
      </div>
    </Card>
  );
}
