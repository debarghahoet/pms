// The one raw `<input type="file">` of the area: the kit has no file picker yet, so it is kept to this component, hidden
// behind a kit Button that opens it. When the kit has one, this file is the only place to change.
import { Button } from '@pms/ui';
import { type ReactNode, useRef } from 'react';

export interface FilePickerProps {
  /** The button's words. */
  children: ReactNode;
  accept: string;
  /** The chosen file; the same file may be chosen again. */
  onFile: (file: File) => void;
}

export function FilePicker({ children, accept, onFile }: FilePickerProps): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button onPress={() => input.current?.click()}>{children}</Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file !== undefined) onFile(file);
          event.target.value = ''; // so the same file may be chosen again
        }}
      />
    </>
  );
}
