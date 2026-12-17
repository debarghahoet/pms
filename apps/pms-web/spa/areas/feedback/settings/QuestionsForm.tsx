// The default questions as a card of compact rows: each opens in a dialog to reword, and a menu removes it or moves it. Added, edited
// and removed questions are kept until Save questions, the page's one filled button. Requests already sent keep the questions they
// were sent with.
import type { WsQuestionSet } from '@pms/contracts/api';
import { Button, Card, DataTable, type DataTableColumn, InlineMessage, Menu, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { Page } from '../../../shared/layout.tsx';
import { writeMessage } from '../../../shared/write.ts';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { QUESTIONS_MAX } from '../common/limits.ts';
import { FEEDBACK } from '../copy.ts';
import { useSaveQuestions } from '../mutations.ts';
import { QuestionDialog } from './QuestionDialog.tsx';
import { freshId, type Row } from './questions.ts';

const S = FEEDBACK.settings;

export function QuestionsForm({ initial, back, banner }: { initial: WsQuestionSet; back: { href: string; label: string }; banner: ReactNode }): ReactNode {
  const [rows, setRows] = useState<Row[]>(() => initial.map((question) => ({ ...question, key: question.id })));
  const [editing, setEditing] = useState<Row | null | undefined>(undefined);
  const save = useSaveQuestions(() => {
    toast.success(S.saved, { description: S.savedNext });
  });
  const message = writeMessage(save.error);
  const full = rows.length >= QUESTIONS_MAX;
  const move = (index: number, by: -1 | 1): void =>
    setRows((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      if (item !== undefined) next.splice(index + by, 0, item);
      return next;
    });
  const columns: DataTableColumn<Row>[] = [
    { id: 'text', header: S.text, cell: (row) => row.text },
    { id: 'kind', header: S.kind, width: '24%', cell: (row) => S.kinds[row.kind] },
    { id: 'required', header: S.requiredHeader, width: '16%', cell: (row) => (row.required ? S.yes : S.no) },
    {
      id: 'menu',
      header: S.actions,
      hideHeader: true,
      align: 'end',
      width: '8%',
      cell: (row) => {
        const index = rows.findIndex((entry) => entry.key === row.key);
        return (
          <Menu
            kind="more"
            label={S.actions}
            accessibleName={S.actionsFor(row.text)}
            size="sm"
            align="end"
            items={[
              { id: 'edit', label: S.edit },
              { id: 'up', label: S.moveUp, ...(index === 0 ? { disabledReason: S.first } : {}) },
              { id: 'down', label: S.moveDown, ...(index === rows.length - 1 ? { disabledReason: S.last } : {}) },
              { id: 'remove', label: S.removeLabel, tone: 'danger', ...(rows.length > 1 ? {} : { disabledReason: S.minNeeded }) },
            ]}
            onAction={(id) => {
              if (id === 'edit') setEditing(row);
              else if (id === 'up') move(index, -1);
              else if (id === 'down') move(index, 1);
              else setRows((list) => list.filter((entry) => entry.key !== row.key));
            }}
          />
        );
      },
    },
  ];
  return (
    <Page
      title={S.title}
      purpose={S.purpose}
      width="wide"
      back={back}
      actions={
        <Button variant="primary" isPending={save.isPending} pendingLabel={S.saving} onPress={() => save.mutate(rows.map((row) => ({ id: row.id, kind: row.kind, required: row.required, text: row.text.trim() })))}>
          {S.save}
        </Button>
      }
    >
      {banner}
      <Dash>
        {message ? (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        ) : null}
        <DashRow height="chart" columns="1">
          <Card
            as="section"
            fixed
            padding="sm"
            icon="settings"
            heading={S.card}
            info={S.intro}
            footer={
              <>
                <span id="feedback-settings-max">{full ? S.maxReached : ''}</span>
                <Button variant="quiet" size="sm" {...(full ? { disabledReasonId: 'feedback-settings-max' } : {})} onPress={() => setEditing(null)}>
                  {S.add}
                </Button>
              </>
            }
          >
            <DataTable flush truncate caption={S.card} columns={columns} rows={rows} rowKey={(row) => row.key} density="regular" />
          </Card>
        </DashRow>
      </Dash>
      <QuestionDialog
        question={editing}
        onClose={() => setEditing(undefined)}
        onSave={(patch) => {
          setRows((list) => (editing === null || editing === undefined ? [...list, { key: freshId(list), id: freshId(list), ...patch }] : list.map((entry) => (entry.key === editing.key ? { ...entry, ...patch } : entry))));
          setEditing(undefined);
        }}
      />
    </Page>
  );
}
