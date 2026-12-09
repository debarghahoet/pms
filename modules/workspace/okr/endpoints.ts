// The okr module's endpoints (API-200 to API-217, docs/dev/workspace.md): objectives at company, department and
// individual level, their key results and progress updates, approval, comments and the change log. Reads are in
// ./read.ts, writes in ./write.ts, who may do what in ./data.ts, and the arithmetic in ./progress.ts.
import type { WsRoute } from '../core/index.ts';
import { readEndpoints } from './read.ts';
import { writeEndpoints } from './write.ts';

export const okrEndpoints: readonly WsRoute[] = [...readEndpoints, ...writeEndpoints];
