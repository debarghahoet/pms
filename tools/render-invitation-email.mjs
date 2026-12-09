// Writes the invitation email to test-results/email/ for looking at in a browser, without sending anything:
//   invitation.html          the email as sent, with the pictures read from apps/pms-web/spa/public/email/ as local files
//   invitation-nostyle.html  the same with the <style> block removed, which is how a client that ignores it shows it
//   invitation.txt           the subject and the plain-text part
// Usage: node --disable-warning=ExperimentalWarning tools/render-invitation-email.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { invitationEmail } from '../modules/workspace/people/invitationEmail.ts';

const ORIGIN = 'https://app.synthetic.example';
const email = invitationEmail({ appOrigin: ORIGIN, orgName: 'Synthetic', invitedBy: 'Admin Person' });
// only the pictures' addresses change, so the links and the footer read as they will in a real message
const pictures = `${pathToFileURL(resolve('apps/pms-web/spa/public')).href}/email/`;
const local = email.html.replaceAll(`${ORIGIN}/email/`, pictures);
mkdirSync('test-results/email', { recursive: true });
writeFileSync('test-results/email/invitation.html', local);
writeFileSync('test-results/email/invitation-nostyle.html', local.replace(/<style>[\s\S]*?<\/style>/, ''));
writeFileSync('test-results/email/invitation.txt', `Subject: ${email.subject}\n\n${email.text}\n`);
console.log('Wrote test-results/email/invitation.html, invitation-nostyle.html and invitation.txt');
