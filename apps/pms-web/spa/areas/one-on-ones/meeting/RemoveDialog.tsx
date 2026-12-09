// Removing an item: asks first, and says if it also leaves the earlier meetings it was carried over from. Open while an
// item is given, which is how the page's `do=remove:<id>` address opens it.
import type { WsMeetingItem } from '@pms/contracts/api';
import { Button, Dialog, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import type { Meeting } from '../model.ts';
import { useRemoveItem } from '../mutations.ts';

export function RemoveDialog({ meeting, item, onClose }: { meeting: Meeting; item: WsMeetingItem | null; onClose: () => void }): ReactNode {
  const words = ONE_ON_ONES.items;
  const save = useRemoveItem(meeting.id, {
    onDone: () => {
      toast.success(words.removed);
      onClose();
    },
  });
  return (
    <Dialog
      variant="confirm"
      title={item === null ? words.remove : words.removeTitle(item.text)}
      description={words.removeBody(item?.carriedOver ?? false)}
      isOpen={item !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {words.removeKeep}
          </Button>
          <Button variant="danger" isPending={save.isPending} pendingLabel={words.removing} onPress={() => (item === null ? undefined : save.mutate(item.id))}>
            {words.removeConfirm}
          </Button>
        </>
      }
    >
      <WriteError message={writeMessage(save.error)} />
    </Dialog>
  );
}
