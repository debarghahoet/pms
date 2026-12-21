// The people page's address: the view, its filters and the overlays are all in the query string, so a view can be
// bookmarked and shared, Back returns to it, and a link to `?person=<id>` opens that person over the list. Eager
// (area.ts imports it), so it holds no component.
import { WS_PEOPLE_STATE, type WsPeopleDepartment, type WsPeopleState } from '@pms/contracts/api';
import { PRODUCT } from '../../routing/product.ts';
import type { ListFilters } from './queries.ts';

const ALL_VIEWS = ['directory', 'admin', 'departments', 'tree'] as const;
export type PeopleView = (typeof ALL_VIEWS)[number];
/** The views this build has: the org tree is the pilot's, so the full product accepts only the first three (`?view=tree` falls back to the directory). */
export const PEOPLE_VIEWS: readonly PeopleView[] = PRODUCT === 'pilot' ? ALL_VIEWS : ALL_VIEWS.filter((view) => view !== 'tree');

/** A choice in a select: its id and the words it shows. */
export type Choice = { readonly id: string; readonly name: string };

/** What the page's query string may hold. Every key is set or undefined (exactOptionalPropertyTypes). */
export interface PeopleSearch {
  view?: PeopleView | undefined;
  /** The search text. */
  q?: string | undefined;
  /** A department's id to filter by. */
  department?: string | undefined;
  /** A state to filter the admin table by. */
  state?: WsPeopleState | undefined;
  /** The page of the list, from 2 (1 is left out). */
  page?: number | undefined;
  /** The person whose details are open over the list. */
  person?: string | undefined;
  /** The person being edited, in the drawer. */
  edit?: string | undefined;
  /** The add drawer: one person, or several from a file. */
  add?: 'one' | 'many' | undefined;
  /** The department dialog: `new`, or a department's id. On the pilot's org tree it is the department shown (no key: the first). */
  dept?: string | undefined;
  /** The pilot's pod drawer: `new`, or a pod's id. */
  pod?: string | undefined;
  /** The pilot's position drawer: `new`, or a position's id. */
  position?: string | undefined;
  /** The pilot's reporting-line drawer: a person's id. */
  assign?: string | undefined;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

/** Reads the query string, dropping anything that is not one of these keys with one of these values. */
export function peopleSearch(search: Record<string, unknown>): PeopleSearch {
  const view = PEOPLE_VIEWS.find((candidate) => candidate === search.view);
  const state = WS_PEOPLE_STATE.find((candidate) => candidate === search.state);
  const page = typeof search.page === 'number' ? search.page : typeof search.page === 'string' ? Number(search.page) : undefined;
  return {
    view,
    q: text(search.q)?.slice(0, 80),
    department: text(search.department),
    state,
    page: page !== undefined && Number.isInteger(page) && page >= 2 && page <= 100_000 ? page : undefined,
    person: text(search.person),
    edit: text(search.edit),
    add: search.add === 'one' || search.add === 'many' ? search.add : undefined,
    dept: text(search.dept),
    ...(PRODUCT === 'pilot' ? { pod: text(search.pod), position: text(search.position), assign: text(search.assign) } : {}),
  };
}

/** The filters a list is read with, from the address. */
export function filtersOf(search: PeopleSearch, withState: boolean): ListFilters {
  return { q: (search.q ?? '').trim(), department: search.department, state: withState ? search.state : undefined, page: search.page ?? 1 };
}

/** Whether any filter narrows the list: what makes an empty list "no match" rather than "nobody yet". */
export const isFiltered = (filters: ListFilters): boolean => filters.q !== '' || filters.department !== undefined || filters.state !== undefined;

/** The page's address with some keys changed (undefined drops a key): for links, which open in a new tab too. */
export function hrefWith(search: PeopleSearch, patch: Partial<PeopleSearch>): string {
  const merged: Record<string, unknown> = { ...search, ...patch };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text === '' ? '/people' : `/people?${text}`;
}

/** The department the tree opens on when the address names none: the one with the most people (the first by name if they tie). */
export function defaultDepartment<T extends Pick<WsPeopleDepartment, 'peopleCount'>>(departments: readonly T[]): T | undefined {
  return departments.reduce<T | undefined>((best, candidate) => (best === undefined || candidate.peopleCount > best.peopleCount ? candidate : best), undefined);
}
