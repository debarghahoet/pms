// Add several people from a file: a drawer (`?add=many`) with three steps. Upload a CSV file or paste its text, which is
// read here in the browser; check every line before anything is sent; then add the people one request at a time with a
// progress bar and a result for each line. Admin only and rarely used, so it is its own chunk (../lazy.ts).
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Drawer } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { PEOPLE } from '../copy.ts';
import { BulkBody } from './BulkBody.tsx';

export interface BulkDrawerProps {
  isOpen: boolean;
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
}

export function BulkDrawer({ isOpen, departments, onClose }: BulkDrawerProps): ReactNode {
  const [running, setRunning] = useState(false);
  return (
    <Drawer
      title={PEOPLE.bulk.title}
      description={PEOPLE.bulk.help}
      size="lg"
      isOpen={isOpen}
      onOpenChange={(open) => !open && !running && onClose()}
      isDismissable={!running}
      isKeyboardDismissDisabled={running}
      closeLabel={PEOPLE.close}
    >
      {isOpen ? <BulkBody departments={departments} onRunning={setRunning} /> : null}
    </Drawer>
  );
}
