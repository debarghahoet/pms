// The Worker's socket module resolves in the runtime the SMTP sender runs in. It makes no connection: the sender loads it
// only when it is first used, inside a request, and the tests of the conversation use a fake socket instead.
import { expect, it } from 'vitest';

it('has cloudflare:sockets, which the SMTP sender loads on first use', async () => {
  const sockets = await import('cloudflare:sockets');
  expect(typeof sockets.connect).toBe('function');
});
