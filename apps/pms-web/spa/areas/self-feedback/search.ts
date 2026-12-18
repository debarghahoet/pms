// The self feedback page's query string: the tab, the detail drawer's id and which form is open. Pure, so the route can read it eagerly.
export type SelfFeedbackTab = 'mine' | 'team';
export type SelfFeedbackForm = 'give' | 'answer';

export interface SelfFeedbackSearch {
  tab?: SelfFeedbackTab | undefined;
  /** The submission whose details the drawer shows. */
  feedback?: string | undefined;
  form?: SelfFeedbackForm | undefined;
}

/** Every key is returned, set or undefined (exactOptionalPropertyTypes): a refused value never reaches the page. */
export function selfFeedbackSearch(search: Record<string, unknown>): SelfFeedbackSearch {
  return {
    tab: search.tab === 'team' ? 'team' : search.tab === 'mine' ? 'mine' : undefined,
    feedback: typeof search.feedback === 'string' && search.feedback !== '' ? search.feedback : undefined,
    form: search.form === 'give' || search.form === 'answer' ? search.form : undefined,
  };
}

export const tabHref = (tab: SelfFeedbackTab): string => (tab === 'team' ? '/self-feedback?tab=team' : '/self-feedback');
