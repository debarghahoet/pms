import { announce } from '@pms/ui';

/** `errorMessage` for a kit field, only when there is one (the kit's props take no explicit undefined). */
export const fieldError = (message: string | undefined): { errorMessage: string } | Record<never, never> => (message === undefined ? {} : { errorMessage: message });

/**
 * After a send that found problems: say them, politely, so a screen reader hears what is wrong without having to find
 * it. Each message is also beside its own field.
 */
export function announceProblems(messages: readonly (string | undefined)[]): void {
  const found = messages.filter((message): message is string => message !== undefined);
  if (found.length > 0) announce(found.join(' '));
}
