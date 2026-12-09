// A form in a dialog starts afresh every time it opens, without remounting the dialog (which would cut its exit short):
// the state is set again during the render in which `isOpen` turns true, the pattern React documents for adjusting state
// to a prop.
import { type Dispatch, type SetStateAction, useState } from 'react';

export function useResetOnOpen<T>(isOpen: boolean, initial: () => T): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState(initial);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setState(initial());
  }
  return [state, setState];
}
