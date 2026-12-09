// Checks a goals form makes before it sends: a message in plain words, or undefined when the value is fine. Pure.
import { WS_OKR_LIMITS } from '@pms/contracts/api';
import { GOALS } from '../copy.ts';

/**
 * The field's message when its text is over the contract's limit (counted as the server counts it), or undefined. What
 * was typed stays: the kit's fields never cut text, so the person sees how far over it is and trims it themselves.
 */
export const overLimit = (text: string, limit: number): string | undefined => (text.length > limit ? GOALS.tooLong(limit, text.length) : undefined);

/** What is wrong with a return note: empty once the person has tried to send it, or over its limit. */
export const returnNoteError = (note: string, tried: boolean): string | undefined => (tried && note.trim() === '' ? GOALS.approvals.needNote : undefined) ?? overLimit(note.trim(), WS_OKR_LIMITS.decisionNote);
