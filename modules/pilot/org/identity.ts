// Sign-in matters for HR admins (owner, 30 Dec; AZ-12): who cannot sign in yet because they have no company address, whose
// sign-in was refused, and the reset that lets a person's next Google sign-in bind their account again. HR admins only.
import { endSessionsStmt } from '@pms/access';
import { PILOT_ATTENTION_MAX, type PilotSigninAttention, type PilotSigninProblem } from '@pms/contracts/api';
import { activity, allowedDomains, audit, forbidden, notFound, prepare, wsFirst, wsRead, wsWrite, type WsContext } from '@pms/workspace';

/** API-416. People who have left are not listed: there is nothing to do for them. */
export async function readSigninAttention(ctx: WsContext): Promise<PilotSigninAttention> {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
  const offDomain = `p.status <> 'exited' AND NOT EXISTS (SELECT 1 FROM json_each(:domains) d WHERE d.value = lower(substr(p.work_email, instr(p.work_email, '@') + 1)))`;
  const params = { domains: JSON.stringify(allowedDomains(ctx.env)) };
  const open = `FROM pilot_signin_problem s JOIN person p ON p.id = s.person_id WHERE p.status <> 'exited'`;
  const [people, peopleCount, problems, problemCount] = await wsRead(ctx, [
    prepare(ctx.db, `SELECT p.id, p.display_name, p.work_email FROM person p WHERE ${offDomain} ORDER BY p.display_name, p.id LIMIT :max`, { ...params, max: PILOT_ATTENTION_MAX }),
    prepare(ctx.db, `SELECT COUNT(*) AS n FROM person p WHERE ${offDomain}`, params),
    prepare(ctx.db, `SELECT p.id, p.display_name, s.reason, s.last_at ${open} ORDER BY s.last_at DESC, p.id, s.reason LIMIT :max`, { max: PILOT_ATTENTION_MAX }),
    prepare(ctx.db, `SELECT COUNT(*) AS n ${open}`),
  ]);
  return {
    cannotSignIn: (people ?? []).map((r) => ({ personId: String(r.id), name: String(r.display_name), email: String(r.work_email) })),
    cannotSignInTotal: Number(peopleCount?.[0]?.n ?? 0),
    problems: (problems ?? []).map((r) => ({ personId: String(r.id), name: String(r.display_name), reason: r.reason as PilotSigninProblem, at: String(r.last_at) })),
    problemsTotal: Number(problemCount?.[0]?.n ?? 0),
  };
}

/**
 * API-417: the person's sign-in link goes back to unbound, so their next Google sign-in with their work address binds that
 * account. Their sessions end with it: the old account is no longer theirs. `bound_at` stays, the record that they have
 * signed in (so the address stays fixed). A disabled link is the kill switch (AZ-20) and is never reopened here.
 */
export async function resetSignIn(ctx: WsContext, personId: string): Promise<{ readonly ok: true }> {
  if (!ctx.actor.isAdmin) throw forbidden('pilot_org_admin_only');
  if (ctx.viewAs !== undefined) throw forbidden('view_only');
  const found = await wsFirst<{ status: string; state: string | null }>(
    ctx,
    'SELECT p.status, l.state FROM person p LEFT JOIN identity_link l ON l.person_id = p.id WHERE p.id = :p',
    { p: personId },
  );
  if (found === null) throw notFound('person_unknown');
  if (found.status === 'exited') throw forbidden('person_deactivated');
  if (found.state === 'disabled') throw forbidden('sign_in_disabled');
  await wsWrite(
    ctx,
    [
      prepare(
        ctx.db,
        // A person with no link row at all (`link_missing`) gets the unbound one everyone starts with.
        `INSERT INTO identity_link (person_id, google_sub, bound_email, state, created_at, updated_at)
         VALUES (:p, NULL, NULL, 'unbound', :now, :now)
         ON CONFLICT (person_id) DO UPDATE SET google_sub = NULL, bound_email = NULL, state = 'unbound', updated_at = :now,
           version = identity_link.version + 1 WHERE identity_link.state <> 'disabled'`,
        { p: personId, now: ctx.now },
      ),
      // A renamed Google address is not something a reset fixes, so that one stays for HR until they get in.
      prepare(ctx.db, "DELETE FROM pilot_signin_problem WHERE person_id = :p AND reason <> 'email_mismatch'", { p: personId }),
      endSessionsStmt(ctx.db, personId),
      activity(ctx, { entityKind: 'person', entityId: personId, action: 'updated', summary: 'Google sign-in was reset' }),
    ],
    { audit: audit(ctx, { action: 'people.update', resource: 'person', ids: [personId], subjectPersonId: personId, basis: 'admin', fields: ['signInLink'] }) },
  );
  return { ok: true };
}
