// The seed's sealed check-ins open with this module's AADs and shapes (08 §12.2; db/seed/checkins.ts), and what this
// module seals opens again only under the same AAD.
import { env } from 'cloudflare:test';
import { Form } from '@pms/contracts/config';
import { contentKeys, importKeks } from '@pms/platform/crypto/content';
import { Budget, REQUEST_LIMITS } from '@pms/platform/quota';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedTestDatabase, TEST_KEK } from '../../db/seed/testkit.ts';
import { openAckNote, openDraft, openItemText, openVersion, sealDraft, sealVersion } from './content.ts';
import { requestKeyRing } from './dal/keys.ts';

const NOW = '2026-12-02T05:30:00.000Z' as IsoInstant;

async function one<T>(sql: string): Promise<T> {
  const row = await env.DB.prepare(sql).first<T>();
  if (row === null) throw new Error(`no row: ${sql}`);
  return row;
}

let form: Form;
const ring = async () => requestKeyRing(env.DB, new Budget(REQUEST_LIMITS), contentKeys(await importKeks(TEST_KEK)), 4, NOW);

beforeAll(async () => {
  await seedTestDatabase(env.DB);
  const forms = await one<{ forms: string }>(
    `SELECT json_extract(definition_json, '$.forms') AS forms FROM programme_version pv JOIN programme p ON p.id = pv.programme_id WHERE p.key = 'tech-growth-checkins'`,
  );
  form = Form.parse((JSON.parse(forms.forms) as { key: string }[]).find((f) => f.key === 'monthly_checkin_form'));
});

describe("the seed's check-ins open here", () => {
  it('a submitted version: its answers and the ids of the action items it raised', async () => {
    const rv = await one<{ id: string; ct: string; items: number }>(
      `SELECT rv.record_id AS id, rv.content_ct AS ct, (SELECT count(*) FROM action_item WHERE origin_record_id = rv.record_id) AS items
         FROM record_version rv JOIN record r ON r.id = rv.record_id JOIN programme p ON p.id = r.programme_id
        WHERE p.key = 'tech-growth-checkins' AND rv.concern_flag = 1 LIMIT 1`,
    );
    const v = await openVersion(await ring(), form, rv.id, 1, rv.ct);
    expect(v.answers.map((a) => a.type)).toEqual(['date', 'pointers', 'concern_flag']);
    expect(v.answers[2]).toMatchObject({ type: 'concern_flag', value: true, note: expect.stringMatching(/./) });
    expect(v.itemIds).toHaveLength(rv.items);
    expect(v.amendNote).toBeNull();
  });

  it("a draft, under its row's version", async () => {
    const r = await one<{ id: string; ct: string; v: number }>(`SELECT id, draft_ct AS ct, version AS v FROM record WHERE state = 'draft' LIMIT 1`);
    const d = await openDraft(await ring(), form, r.id, r.v, r.ct);
    expect(d.answers.map((a) => a.questionId)).toEqual(['conversation_date', 'pointers']);
    expect(d.actionItems).toEqual([]);
  });

  it("an action item's text and an acknowledgement's note", async () => {
    const item = await one<{ id: string; ct: string }>(`SELECT id, text_ct AS ct FROM action_item LIMIT 1`);
    expect((await openItemText(await ring(), item.id, item.ct)).length).toBeGreaterThan(0);
    const ack = await one<{ id: string; ct: string }>(`SELECT id, comment_ct AS ct FROM acknowledgement WHERE comment_ct IS NOT NULL LIMIT 1`);
    expect(await openAckNote(await ring(), ack.id, ack.ct)).toBe('Thanks, agreed on the actions.');
  });
});

describe('sealing', () => {
  const RECORD = '0b7f8a52-3c1e-4d6a-9b2f-5e8c7d1a4f30';
  const on = '2026-12-02' as IsoDate;

  it('round-trips a version and a draft, with an amend note and new items', async () => {
    const r = await ring();
    const answers = [{ type: 'pointers' as const, questionId: 'pointers', value: ['One.', 'Two.'] }];
    const sealed = await sealVersion(r, form, RECORD, 2, on, { answers, itemIds: ['a', 'b'], amendNote: 'Added the second pointer.' });
    expect(await openVersion(r, form, RECORD, 2, sealed)).toEqual({ answers, itemIds: ['a', 'b'], amendNote: 'Added the second pointer.' });
    const items = [{ text: 'Write up the design notes', owner: 'self' as const, state: 'open' as const }];
    const draft = await sealDraft(r, form, RECORD, 3, on, { answers, actionItems: items });
    expect(await openDraft(r, form, RECORD, 3, draft)).toEqual({ answers, actionItems: items });
  });

  it('refuses to open under another version or row', async () => {
    const r = await ring();
    const sealed = await sealDraft(r, form, RECORD, 3, on, { answers: [], actionItems: [] });
    await expect(openDraft(r, form, RECORD, 2, sealed)).rejects.toMatchObject({ code: 'INTERNAL' });
    await expect(openVersion(r, form, RECORD, 3, sealed)).rejects.toMatchObject({ code: 'INTERNAL' });
  });
});
