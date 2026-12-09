// What the editor's fields share: their props, and two small helpers.
import type { RecordFull } from '@pms/contracts/api';
import type { CheckinValues, EditorModel, FieldError } from '../model.ts';

export interface CheckinFieldsProps {
  model: EditorModel;
  values: CheckinValues;
  /** A change to some of the values; the page merges it and saves. */
  onChange: (patch: Partial<CheckinValues>) => void;
  errors: readonly FieldError[];
  record: RecordFull;
  /** IST's date: the latest the date held may be. */
  today: string;
  /** The viewer, for "you". */
  me: string;
  amend?: boolean;
}

/** Characters as people count them, not UTF-16 units (09 §9.4's counter). */
export const length = (text: string): number => [...text].length;

export const replaceAt = <T,>(list: readonly T[], index: number, value: T): T[] => list.map((item, i) => (i === index ? value : item));
