// The period's figures in words: a value the API holds in thousandths written for its unit, en-IN. Pure, so it is tested alone.
const NUMBER = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const RUPEES = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** A plain number in the Indian grouping, to at most two decimals. */
export const formatNumber = (value: number): string => NUMBER.format(value);

/** A value in thousandths written for its unit: 125000 rupees is "₹1,25,000". */
export function formatThousandths(unit: 'number' | 'currency' | 'percent', thousandths: number): string {
  const value = thousandths / 1000;
  return unit === 'currency' ? RUPEES.format(value) : unit === 'percent' ? `${NUMBER.format(value)}%` : NUMBER.format(value);
}
