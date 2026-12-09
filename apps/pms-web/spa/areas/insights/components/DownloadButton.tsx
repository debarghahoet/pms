import type { WsInsightsPerson } from '@pms/contracts/api';
import { Button, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { INSIGHTS } from '../copy.ts';
import { insightsCsv, saveFile } from '../csv.ts';

/** The page's one action: a file of the people as they are on screen. It writes nothing, so it works while viewing as someone. */
export function DownloadButton({ rows }: { rows: readonly WsInsightsPerson[] }): ReactNode {
  const download = (): void => {
    saveFile(insightsCsv(rows), INSIGHTS.csv.file(istToday()));
    toast.success(INSIGHTS.csv.done(rows.length));
  };
  return (
    <Button variant="primary" data-tour="insights.primary" onPress={download}>
      {INSIGHTS.download}
    </Button>
  );
}
