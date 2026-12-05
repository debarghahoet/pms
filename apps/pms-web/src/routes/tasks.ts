// API-007 My tasks (08 §7.3; 09 SCR-02). Self only and metadata only, so no audit row (06 §7.1) and no content keys:
// its context is its own, not the check-in routes', so it answers before CONTENT_KEK_V1 is set.
import { TASK_ENDPOINTS } from '@pms/contracts/api';
import { myTasks } from '@pms/workflow';
import { principal, rateLimit, requireSession, type RouteDef, sessionKey } from '../http';

const { id, method, path } = TASK_ENDPOINTS['API-007'];

export const tasks: RouteDef = {
  id,
  method,
  path,
  steps: [
    rateLimit('RL_API', sessionKey),
    requireSession,
    async (c) => c.json(await myTasks({ db: c.env.DB, budget: c.var.budget, now: c.var.now, actor: { personId: principal(c).personId } })),
  ],
};
