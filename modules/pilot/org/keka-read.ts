// One read of Keka for an admin's run (preview, departments, import): its departments once and its Working employees once
// (pages of 200). Keka has no server-side department filter, so the whole Working list is read and filtered here, inside
// its 50 requests a minute. A refusal that retrying cannot fix is a 409 the screen can read; everything else is a 502.
import { AppError } from '@pms/platform/errors';
import { log } from '@pms/platform/log';
import { forbidden, type WsContext } from '@pms/workspace';
import { createKekaClient, type KekaClient, type KekaClientOptions, kekaConfig, KekaError } from './keka-client.ts';
import { type KekaDepartment, type KekaEmployee, parseKekaDepartment, parseKekaEmployee } from './keka-employee.ts';

/** 20 pages of 200 is 4000 people. */
const MAX_EMPLOYEE_PAGES = 20;
const MAX_DEPARTMENT_PAGES = 5;

export interface KekaSnapshot {
  /** Departments that are not archived. */
  readonly departments: readonly KekaDepartment[];
  /** The Working employees; null stands for a record that could not be read. */
  readonly employees: readonly (KekaEmployee | null)[];
  readonly departmentsTruncated: boolean;
  /** True when Keka had more employees than were read, so nobody's absence means anything. */
  readonly employeesTruncated: boolean;
}

export type KekaDepartmentList = Pick<KekaSnapshot, 'departments' | 'departmentsTruncated'>;

/** Admin only; refuses `keka_not_configured` and `keka_forbidden` as a 409. */
async function reading<T>(ctx: WsContext, options: KekaClientOptions, read: (client: KekaClient) => Promise<T>): Promise<T> {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
  const config = kekaConfig(ctx.env, 'admin_import');
  if (config === null) throw new AppError('CONFLICT_STATE', { details: { refusal: 'keka_not_configured' }, reason: 'keka_not_configured' });
  try {
    return await read(createKekaClient(config, options));
  } catch (e) {
    if (e instanceof KekaError) {
      log.warn('keka.read_failed', { code: `keka_${e.code}`, ...(e.status === undefined ? {} : { status: e.status }) });
      if (e.code === 'forbidden') throw new AppError('CONFLICT_STATE', { details: { refusal: 'keka_forbidden', keka: { status: e.status ?? 403 } }, reason: 'keka_forbidden' });
      throw new AppError('UPSTREAM_UNAVAILABLE', { reason: `keka_${e.code}`, details: { keka: e.code } });
    }
    throw e;
  }
}

async function departmentList(client: KekaClient): Promise<KekaDepartmentList> {
  const departments = await client.list('/hris/departments', MAX_DEPARTMENT_PAGES);
  return {
    departments: departments.items.map(parseKekaDepartment).filter((d): d is KekaDepartment => d !== null && !d.archived),
    departmentsTruncated: departments.truncated,
  };
}

/** The departments alone, for choosing the pilot's. */
export const readKekaDepartments = (ctx: WsContext, options: KekaClientOptions = {}): Promise<KekaDepartmentList> => reading(ctx, options, departmentList);

export const readKeka = (ctx: WsContext, options: KekaClientOptions = {}): Promise<KekaSnapshot> =>
  reading(ctx, options, async (client) => {
    const departments = await departmentList(client);
    const employees = await client.list('/hris/employees?employmentStatus=Working', MAX_EMPLOYEE_PAGES);
    return { ...departments, employees: employees.items.map(parseKekaEmployee), employeesTruncated: employees.truncated };
  });
