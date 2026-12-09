/** Eight weeks of nothing: the trend lines' values while they load, so a line has its final size. */
export const SKELETON_WEEKS = [0, 0, 0, 0, 0, 0, 0, 0] as const;

export const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);
