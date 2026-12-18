// KPIs and their monthly entries (API-370 to API-377; paths under /api/v1/pilot). Filled in by the KPI slice.
import { PILOT_KPI_ENDPOINTS } from '@pms/contracts/api';
import { endpoint, notFound, type WsRoute } from '@pms/workspace';

const notBuilt = async (): Promise<never> => {
  throw notFound('pilot_endpoint_not_built');
};

export const kpisEndpoints: readonly WsRoute[] = Object.values(PILOT_KPI_ENDPOINTS).map((contract) => endpoint(contract, notBuilt));
