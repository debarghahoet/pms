/** Clamps to 0..100; anything that is not a finite number is 0. */
export function clampPercent(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
}

/** A figure with at most one decimal place, grouped for en-IN: the charts' shared way of writing an amount. */
export const ONE_DECIMAL = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
