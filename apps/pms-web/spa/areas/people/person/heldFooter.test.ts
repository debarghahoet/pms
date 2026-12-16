// @vitest-environment happy-dom
// An admin's footer over the people list, held (no row known) and loaded (the person's row): the same link and buttons in the same order, for
// everyone an admin can open but a deactivated person, whose row is always known from the table the drawer opens over.
import type { WsPeopleAdminRow } from '@pms/contracts/api';
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PersonActions } from '../actions/usePersonActions.tsx';
import { DrawerFooter } from './DrawerFooter.tsx';

// the footer asks whether an admin is viewing as someone: not here
vi.mock('../../../shared/viewAs/index.ts', () => ({ useViewOnly: () => false, viewOnlyProps: () => ({}) }));

afterEach(cleanup);

const actions: PersonActions = { items: () => [], moreItems: () => [{ id: 'resend', label: 'Resend', onAction: () => undefined }], dialogs: null };
const row = (state: WsPeopleAdminRow['state']): WsPeopleAdminRow => ({ id: 'p1', state }) as WsPeopleAdminRow;

const labels = (props: { row: WsPeopleAdminRow | undefined; admin: boolean }): string[] => {
  const { container } = render(createElement(DrawerFooter, { id: 'p1', actions, onEdit: () => undefined, ...props }));
  const out = [...container.querySelectorAll('a, button')].map((node) => node.textContent?.trim() ?? '');
  cleanup();
  return out;
};

describe('the people drawer\'s footer', () => {
  it('holds More and Edit details, with the link to the page, for an admin before any row is known: the footer an active or invited person ends with', () => {
    const held = labels({ row: undefined, admin: true });
    expect(held).toHaveLength(3);
    expect(labels({ row: row('active'), admin: true })).toEqual(held);
    expect(labels({ row: row('invited'), admin: true })).toEqual(held);
  });

  it('has no Edit details for a deactivated person, from their row', () => {
    expect(labels({ row: row('deactivated'), admin: true })).toHaveLength(2);
  });

  it('is the link to the page alone for everyone who is not an admin', () => {
    expect(labels({ row: undefined, admin: false })).toHaveLength(1);
  });
});
