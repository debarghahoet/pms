import { SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { FieldStack } from '../components/frames.tsx';

const WIDTHS = ['40%', '55%', '45%', '60%', '35%'] as const;

/** The edit form's boxes while the person is read: a bar where each field's words will be. */
export function FormSkeleton(): ReactNode {
  return (
    <FieldStack busy>
      {WIDTHS.map((width) => (
        <SkeletonBar key={width} width={width} />
      ))}
    </FieldStack>
  );
}
