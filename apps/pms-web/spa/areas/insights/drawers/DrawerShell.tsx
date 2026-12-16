import { Button, Drawer } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../copy.ts';

export interface DrawerShellProps {
  title: string;
  description: ReactNode;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  children: ReactNode;
}

/**
 * The frame both drawers share. They are views of the answer the page already holds, so they open at once and read
 * nothing: no skeleton, no failure of their own. The footer's Close is the one action.
 */
export function DrawerShell({ title, description, isOpen, onOpenChange, children }: DrawerShellProps): ReactNode {
  return (
    <Drawer title={title} description={description} isOpen={isOpen} onOpenChange={onOpenChange} closeLabel={INSIGHTS.drawer.close} footer={<Button slot="close" data-footer-lead>{INSIGHTS.drawer.close}</Button>}>
      {children}
    </Drawer>
  );
}
