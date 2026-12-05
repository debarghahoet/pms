import { describe, expect, it, vi } from 'vitest';
import { log, redact } from './index';

describe('platform/log', () => {
  it('redacts keys that may carry content or credentials', () => {
    expect(redact({ route: '/api/x', noteText: 'private', sessionToken: 'abc', count: 2 })).toEqual({
      route: '/api/x',
      noteText: '[redacted]',
      sessionToken: '[redacted]',
      count: 2,
    });
  });

  it('writes one JSON line per event', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    log.info('jobs.tick', { cron: '* * * * *' });
    expect(spy).toHaveBeenCalledWith(JSON.stringify({ level: 'info', event: 'jobs.tick', cron: '* * * * *' }));
    spy.mockRestore();
  });
});
