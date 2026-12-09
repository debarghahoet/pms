// Step one: the file. Upload a CSV file or paste its text; either is read here in the browser and never sent as a file.
import { Button, InlineMessage, TextArea } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { Block } from '../components/frames.tsx';
import { Wrap } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './bulk.module.css';
import { CSV_MAX_CHARS } from './csv.ts';
import { downloadTemplate } from './downloadTemplate.ts';
import { FilePicker } from './FilePicker.tsx';

export interface FileStepProps {
  text: string;
  onText: (text: string) => void;
  /** Reads and checks this text. */
  onCheck: (text: string) => void | Promise<void>;
  /** The check is waiting for the server: the button says so and cannot be pressed twice. */
  checking: boolean;
  /** Move focus to the step's heading: the step replaced the button that was pressed. */
  focusTitle: boolean;
}

export function FileStep({ text, onText, onCheck, checking, focusTitle }: FileStepProps): ReactNode {
  const viewOnly = useViewOnly();
  const [problem, setProblem] = useState<string | null>(null);

  const readFile = async (file: File): Promise<void> => {
    setProblem(null);
    if (file.size > CSV_MAX_CHARS * 2) {
      setProblem(PEOPLE.bulk.fileTooBig);
      return;
    }
    try {
      const content = await file.text();
      onText(content);
      await onCheck(content);
    } catch {
      setProblem(PEOPLE.bulk.fileFailed);
    }
  };

  return (
    <div className={styles.bulk}>
      <Block title={PEOPLE.bulk.columnsHeading} level={3} focusTitle={focusTitle}>
        <Wrap>{PEOPLE.bulk.columnsLine}</Wrap>
      </Block>
      <div className={styles.actions}>
        <Button onPress={downloadTemplate}>{PEOPLE.bulk.template}</Button>
        <FilePicker accept=".csv,text/csv,text/plain" onFile={(file) => void readFile(file)}>
          {PEOPLE.bulk.upload}
        </FilePicker>
      </div>
      {problem === null ? null : (
        <InlineMessage variant="error" live>
          {problem}
        </InlineMessage>
      )}
      <TextArea label={PEOPLE.bulk.pasteLabel} description={PEOPLE.bulk.pastePlaceholder} value={text} onChange={onText} />
      <div className={styles.actions}>
        <Button
          variant="primary"
          {...viewOnlyProps(viewOnly)}
          isPending={checking}
          pendingLabel={PEOPLE.bulk.preview.checking}
          onPress={() => (text.trim() === '' ? setProblem(PEOPLE.bulk.checkNeed) : void onCheck(text))}
        >
          {PEOPLE.bulk.check}
        </Button>
        <Button slot="close">{PEOPLE.cancel}</Button>
      </div>
    </div>
  );
}
