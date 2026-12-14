// A Home card with nothing in it: the kit's EmptyCard (the same header and height as the card it stands for, one muted line, at most one
// quiet button) whose button goes to the page that fills it. The card's own title says what would be here, so the line says only that
// there is none.
import { EmptyCard, type EmptyCardProps } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';

type OmitAction<T> = T extends unknown ? Omit<T, 'action'> : never;

export type HomeEmptyCardProps = OmitAction<EmptyCardProps> & {
  /** The one way to fill it: where it goes, and what the button says. Left out, no button. */
  action?: { href: string; label: string };
};

export function HomeEmptyCard({ action, ...card }: HomeEmptyCardProps): ReactNode {
  const navigate = useNavigate();
  return <EmptyCard {...(card as OmitAction<EmptyCardProps>)} {...(action === undefined ? {} : { action: { label: action.label, onPress: () => void navigate({ href: action.href }) } })} />;
}
