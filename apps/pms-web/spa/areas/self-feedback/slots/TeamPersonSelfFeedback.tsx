// The slot on a report's page (`/team/$personId`): the "Self feedback" section, to ask for it, withdraw the request and reply.
// A stub from the foundation that renders nothing; the second builder fills it, and the report's page imports it as it is.
import type { ReactNode } from 'react';

export interface TeamPersonSelfFeedbackProps {
  personId: string;
}

export function TeamPersonSelfFeedback(props: TeamPersonSelfFeedbackProps): ReactNode {
  void props;
  return null;
}
