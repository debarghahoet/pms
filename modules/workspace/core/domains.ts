// The company's address domains: who can sign in, who is emailed, and whose address a colleague may search by.

/**
 * The domains an address may be in: `ALLOWED_HD` as the sign-in reads it (comma-separated, lower case, a placeholder
 * counts for nothing), and `synthetic.example` everywhere but production, so staging and tests can add their own
 * people. No valid domain at all is not an error here: it refuses every address, which is the right answer.
 */
export function allowedDomains(env: Readonly<Record<string, unknown>>): string[] {
  const listed = typeof env.ALLOWED_HD === 'string' ? env.ALLOWED_HD.split(',') : [];
  const domains = listed.map((d) => d.trim().toLowerCase()).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d));
  if (env.ENVIRONMENT !== 'production') domains.push('synthetic.example');
  return [...new Set(domains)];
}

/** SQL: the address in `column` is on one of the domains bound as `:domains` (a JSON array). */
export const onCompanyDomain = (column: string): string =>
  `EXISTS (SELECT 1 FROM json_each(:domains) d WHERE d.value = lower(substr(${column}, instr(${column}, '@') + 1)))`;
