// A button that goes to another page of the app. The kit has no link that looks like a button, so this is the one place
// Home pairs a Button with the router; the cards and the header take an address and stay free of the router.
import { Button, type ButtonProps } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';

export type NavButtonProps = Omit<ButtonProps, 'onPress' | 'isPending' | 'pendingLabel'> & { href: string };

export function NavButton({ href, children, ...button }: NavButtonProps): ReactNode {
  const navigate = useNavigate();
  return (
    <Button {...button} onPress={() => void navigate({ href })}>
      {children}
    </Button>
  );
}
