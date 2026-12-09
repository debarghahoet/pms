// The overlays of the meeting page. They share one query key, `do`: `complete`, `reschedule`, `cancel`, `action` (a new
// action item), `point` (a new talking point), `item:<id>` (edit one) or `remove:<id>` (remove one), so the URL opens each directly, Back closes it,
// and never two at once. An address for something the person may not do (an item that is not theirs to remove, a
// closed agenda) opens nothing.
import type { WsMeeting, WsMeetingItem } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { type Meeting, type Side } from '../model.ts';
import { CancelDialog } from './CancelDialog.tsx';
import { CompleteDialog } from './CompleteDialog.tsx';
import { ItemDialog } from './ItemDialog.tsx';
import { PointDialog } from './PointDialog.tsx';
import { RemoveDialog } from './RemoveDialog.tsx';
import { RescheduleDialog } from './RescheduleDialog.tsx';

export interface MeetingDialogsProps {
  meeting: Meeting;
  content: WsMeeting['content'];
  side: Side;
  today: string;
  /** The value of the `do` key, or undefined while no overlay is open. */
  doing: string | undefined;
  /** Whether the meeting can still be completed, moved or cancelled. */
  canChange: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onClose: () => void;
}

/** What the server would take: a talking point while the agenda is open, an action item that has not moved on. */
const writable = (meeting: Meeting, item: WsMeetingItem): boolean => (item.kind === 'talking_point' ? meeting.state === 'scheduled' : !item.carriedForward);

export function MeetingDialogs({ meeting, content, side, today, doing, canChange, onOpenChange, onClose }: MeetingDialogsProps): ReactNode {
  const itemAt = (prefix: string): WsMeetingItem | undefined =>
    doing?.startsWith(prefix) ? [...(content?.agenda ?? []), ...(content?.actions ?? [])].find((item) => item.id === doing.slice(prefix.length)) : undefined;
  // the words of an item by their author only; the owner and due date of an action item by either person
  const editing = itemAt('item:');
  const found = editing !== undefined && writable(meeting, editing) && (editing.kind === 'action_item' || editing.authorId === side.me) ? editing : undefined;
  const removal = itemAt('remove:');
  const removing = removal !== undefined && writable(meeting, removal) && removal.authorId === side.me ? removal : null;
  return (
    <>
      <CompleteDialog meeting={meeting} content={content} isOpen={doing === 'complete' && canChange} onOpenChange={onOpenChange} onDone={onClose} />
      <RescheduleDialog meeting={meeting} isOpen={doing === 'reschedule' && canChange} onOpenChange={onOpenChange} onDone={onClose} today={today} />
      <CancelDialog meeting={meeting} isOpen={doing === 'cancel' && canChange} onOpenChange={onOpenChange} onDone={onClose} />
      <ItemDialog
        meeting={meeting}
        side={side}
        item={found}
        isOpen={(doing === 'action' && meeting.state !== 'cancelled') || found !== undefined}
        onOpenChange={onOpenChange}
        onDone={onClose}
      />
      <PointDialog meeting={meeting} isOpen={doing === 'point' && meeting.state === 'scheduled'} onOpenChange={onOpenChange} onDone={onClose} />
      <RemoveDialog meeting={meeting} item={removing} onClose={onClose} />
    </>
  );
}
