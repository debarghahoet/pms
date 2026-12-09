// The card's one write, hiding a list or bringing it back (API-331). Optimistic: the list is gone at once, and back if
// the server refuses. The page's loader reads the saved state again after a write, so what is held here is only what
// was pressed this visit.
import type { WsHomeChecklistAudience } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { useState } from 'react';
import { useWrite } from '../../../../shared/write.ts';
import { HOME_PAGE } from '../../copy.ts';
import { setChecklistDismissed } from '../../queries.ts';

const G = HOME_PAGE.gettingStarted;

export interface ChecklistVisibility {
  /** The audiences hidden this visit, before the server has been read again. */
  hidden: ReadonlySet<WsHomeChecklistAudience>;
  /** Hide (`dismissed`) or show a list. `onRefused` runs when the server refuses, before the list is put back. */
  set: (audience: WsHomeChecklistAudience, dismissed: boolean, onRefused?: () => void) => void;
}

export function useChecklistVisibility(): ChecklistVisibility {
  const [hidden, setHidden] = useState<ReadonlySet<WsHomeChecklistAudience>>(new Set());
  const write = useWrite(setChecklistDismissed, {
    onDone: (done) => {
      toast.success(done.dismissed ? G.hiddenToast : G.shownToast);
    },
  });
  return {
    hidden,
    set: (audience, dismissed, onRefused) => {
      setHidden((prev) => new Set(dismissed ? [...prev, audience] : [...prev].filter((a) => a !== audience)));
      write.mutate(
        { audience, dismissed },
        {
          onError: () => {
            onRefused?.();
            setHidden((prev) => new Set(dismissed ? [...prev].filter((a) => a !== audience) : [...prev, audience]));
            toast.error(G.failed);
          },
        },
      );
    },
  };
}
