// Self feedback (API-380 to API-385; paths under /api/v1/pilot/self-feedback). Stubs from the foundation: the second
// builder replaces this file with the handlers.
import { PILOT_SELF_FEEDBACK_ENDPOINTS } from '@pms/contracts/api';
import { endpoint, notFound, type WsRoute } from '@pms/workspace';

const notBuilt = async (): Promise<never> => {
  throw notFound('pilot_endpoint_not_built');
};

export const selfFeedbackEndpoints: readonly WsRoute[] = Object.values(PILOT_SELF_FEEDBACK_ENDPOINTS).map((contract) => endpoint(contract, notBuilt));
