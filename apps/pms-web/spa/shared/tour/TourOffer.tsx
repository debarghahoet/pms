// The small dialog that offers a tour: Start the tour, or Not now. It starts nothing itself.
import { Button, Dialog } from '@pms/ui';
import type { ReactNode } from 'react';
import { TOUR } from './copy.ts';
import type { TourId } from './tours.ts';

export interface TourOfferProps {
  /** Which tour's words to show. Keep the last one while the dialog closes, so its words do not change as it fades. */
  id: TourId;
  isOpen: boolean;
  onStart: () => void;
  /** "Not now", Escape and a press outside. */
  onLater: () => void;
}

export function TourOffer({ id, isOpen, onStart, onLater }: TourOfferProps): ReactNode {
  const offer = TOUR.offer[id];
  return (
    <Dialog
      variant="form"
      title={offer.title}
      description={offer.body}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onLater();
      }}
      actions={
        <>
          <Button variant="secondary" onPress={onLater}>
            {TOUR.offer.later}
          </Button>
          <Button variant="primary" autoFocus onPress={onStart}>
            {TOUR.offer.start}
          </Button>
        </>
      }
    />
  );
}
