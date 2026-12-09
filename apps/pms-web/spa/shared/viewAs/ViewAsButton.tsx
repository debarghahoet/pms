// "View as" for an admin, on a person's row or page (API-347): opens the reason dialog (ViewAsDialog), which starts a
// view-only look at the app as that person. Shows nothing to anyone who is not an admin, to an admin already viewing as
// someone, and for the admin's own row, so it is decided at first paint and never appears later.
import { Button } from '@pms/ui';
import { type ReactElement, useState } from 'react';
import { useWorkspace } from '../workspace.ts';
import { VIEW_AS } from './copy.ts';
import { isViewingAs } from './session.ts';
import { ViewAsDialog } from './ViewAsDialog.tsx';

export interface ViewAsButtonProps {
  /** Who to view as: the id and the name the dialog and the bar use. */
  person: { readonly id: string; readonly displayName: string };
  /** The button's look; a row action is `quiet`. */
  variant?: 'secondary' | 'quiet';
  /** Say only "View as" on the button (a table row, where the name is already in the row); its accessible name still has the person's. */
  compact?: boolean;
}

export function ViewAsButton({ person, variant = 'secondary', compact = false }: ViewAsButtonProps): ReactElement | null {
  const { api, session } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false); // the dialog is built on the first press, and kept so it can close and return focus
  const mayView = session.capabilities.includes('workspace.admin') && !isViewingAs(session) && person.id !== session.person.id;
  if (!mayView) return null;
  return (
    <>
      <Button
        variant={variant}
        size="sm"
        onPress={() => {
          setAsked(true);
          setOpen(true);
        }}
        {...(compact ? { 'aria-label': VIEW_AS.button.open(person.displayName) } : {})}
      >
        {compact ? VIEW_AS.button.short : VIEW_AS.button.open(person.displayName)}
      </Button>
      {asked ? <ViewAsDialog api={api} person={person} isOpen={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
