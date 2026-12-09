// The form the drawer shows in place of the details: edit the goal, add or change a key result, post an update, or return
// the goal with a note. Its own chunk, fetched once the details are up, so the first press on Edit finds it ready.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { EditObjectiveForm } from '../forms/EditObjectiveForm.tsx';
import { KeyResultForm } from '../forms/KeyResultForm.tsx';
import { ReturnForm } from '../forms/ReturnForm.tsx';
import type { FormProps } from '../forms/shared.ts';
import { UpdateForm } from '../forms/UpdateForm.tsx';
import type { Mode } from './mode.ts';

export interface DrawerFormProps extends FormProps {
  /** Any mode but the details. */
  mode: Exclude<Mode, { kind: 'view' }>;
  detail: WsOkrObjectiveDetail;
}

export function DrawerForm({ mode, detail, onDone, onPending }: DrawerFormProps): ReactNode {
  switch (mode.kind) {
    case 'edit':
      return <EditObjectiveForm detail={detail} onDone={onDone} onPending={onPending} />;
    case 'kr':
      return <KeyResultForm detail={detail} kr={mode.kr} onDone={onDone} onPending={onPending} />;
    case 'update':
      return <UpdateForm kr={mode.kr} onDone={onDone} onPending={onPending} />;
    case 'return':
      return <ReturnForm id={detail.objective.id} onDone={onDone} onPending={onPending} />;
  }
}
