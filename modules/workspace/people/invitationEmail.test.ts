// The invitation email: what it says, and that it is built the way email needs. The pictures are checked in
// apps/pms-web/spa/emailImages.test.ts. The look itself is checked by eye (test-results/email, from tools/render-invitation-email.mjs).
import { describe, expect, it } from 'vitest';
import { invitationEmail, invitationHtml, invitationText, invitationTitle, signInLink } from './invitationEmail.ts';

const ORIGIN = 'https://app.synthetic.example';
const facts = { appOrigin: ORIGIN, orgName: 'Synthetic', invitedBy: 'Admin Person' };

describe('the words', () => {
  it('name the organisation when there is one, and the person who invited', () => {
    expect(invitationTitle()).toBe("You're invited to the performance workspace");
    expect(invitationTitle({ orgName: 'Synthetic' })).toBe("You're invited to the Synthetic performance workspace");
    expect(invitationTitle({ orgName: '   ' })).toBe("You're invited to the performance workspace");
    const text = invitationText(ORIGIN, { orgName: 'Synthetic', invitedBy: 'Admin Person' });
    expect(text).toBe(
      [
        "You're invited to the Synthetic performance workspace",
        'Admin Person invited you to join. Use it for your goals, 1:1s, feedback and reviews, all in one place.',
        `Accept invitation: ${ORIGIN}/sign-in?return=%2Fhome`,
        'Sign in with your work Google account.',
        "You're getting this email because Admin Person added you to the Synthetic performance workspace. You don't need to reply.",
      ].join('\n\n'),
    );
  });

  it('are the copied invitation when no one is named: the same sentences, without the inviter and the footer', () => {
    expect(invitationText(ORIGIN)).toBe(
      "You're invited to the performance workspace\n\nUse it for your goals, 1:1s, feedback and reviews, all in one place.\n\nAccept invitation: https://app.synthetic.example/sign-in?return=%2Fhome\n\nSign in with your work Google account.",
    );
    expect(invitationText('')).toContain('Sign in at the address you were given.');
    expect(signInLink('https://app.synthetic.example/')).toBe('https://app.synthetic.example/sign-in?return=%2Fhome');
  });

  it('follow the voice guide: no exclamation marks, em dashes or filler', () => {
    const { text, subject } = invitationEmail(facts);
    for (const bad of ['!', '—', 'Here is', "Here's", 'Please note', 'seamless', 'effortless']) {
      expect(text).not.toContain(bad);
      expect(subject).not.toContain(bad);
    }
  });
});

describe('the HTML', () => {
  const html = invitationHtml(facts);

  it('is a 600 px centred table with inline styles, no classes and no web fonts or scripts', () => {
    expect(html).toContain('width="600"');
    expect(html).toContain('max-width:600px');
    expect(html).toContain('align="center"');
    expect(html).not.toMatch(/\sclass=/);
    expect(html).not.toMatch(/<script|<link|@font-face|@import|url\(/i);
    expect(html).toContain("font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI'");
    expect(html).toContain('<html lang="en"');
  });

  it('has an alt text and a size on every image, and its pictures are absolute addresses on the app', () => {
    const images = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(images).toHaveLength(4); // the hero and the three icons
    for (const tag of images) {
      expect(tag).toMatch(/\salt="[^"]+"/);
      expect(tag).toMatch(/\swidth="\d+"/);
      expect(tag).toMatch(/\sheight="\d+"/);
      expect(tag).toMatch(/\ssrc="https:\/\/app\.synthetic\.example\/email\/[a-z-]+\.png"/);
    }
  });

  it('has a hidden preheader, the headline, the inviter, the button and the footer', () => {
    expect(html).toMatch(/<div style="display:none;[^"]*mso-hide:all;">Admin Person invited you\./);
    expect(html).toContain('>You&#39;re invited to the Synthetic performance workspace</h1>');
    expect(html).toContain('Admin Person invited you to join.');
    expect(html).toContain(`href="${ORIGIN}/sign-in?return=%2Fhome"`);
    expect(html).toContain('>Accept invitation</a>');
    expect(html).toContain('Sign in with your work Google account.');
    for (const item of ['Goals', '1:1s', 'Feedback']) expect(html).toContain(`>${item}</div>`);
    expect(html).toContain("You don't need to reply.");
  });

  it('gives every word and background an explicit colour, so a client that inverts the message has something to invert', () => {
    expect(html).toContain('bgcolor="#F4F5FA"');
    expect(html).toContain('bgcolor="#FFFFFF"');
    expect(html).toContain('bgcolor="#4F46E5"');
    expect(html).toContain('prefers-color-scheme: dark');
    for (const tag of html.match(/<(p|h1)\b[^>]*>/g) ?? []) expect(tag, tag).toMatch(/color:#[0-9A-F]{6}/);
  });

  it('escapes what a person typed', () => {
    const hostile = invitationHtml({ appOrigin: ORIGIN, orgName: '<b>Org</b> & "Co"', invitedBy: '<script>alert(1)</script>' });
    expect(hostile).not.toContain('<script>');
    expect(hostile).not.toContain('<b>Org');
    expect(hostile).toContain('&lt;script&gt;alert(1)&lt;/script&gt; invited you to join.');
    expect(hostile).toContain('&amp; &quot;Co&quot;');
  });

  it('says the same things as the plain-text part', () => {
    const { text, html: page } = invitationEmail(facts);
    const strip = page.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '\n').replace(/&#39;/g, "'").replace(/&zwnj;|&nbsp;/g, '');
    for (const sentence of [
      "You're invited to the Synthetic performance workspace",
      'Admin Person invited you to join. Use it for your goals, 1:1s, feedback and reviews, all in one place.',
      'Sign in with your work Google account.',
      "You're getting this email because Admin Person added you to the Synthetic performance workspace. You don't need to reply.",
    ]) {
      expect(text).toContain(sentence);
      expect(strip).toContain(sentence);
    }
    expect(text).toContain(`Accept invitation: ${ORIGIN}/sign-in?return=%2Fhome`);
  });
});
