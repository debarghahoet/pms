import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../errors/index.ts';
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

describe('platform/log request context and failures', () => {
  function capture() {
    const lines: Record<string, unknown>[] = [];
    const push = (line: unknown) => {
      lines.push(JSON.parse(String(line)) as Record<string, unknown>);
    };
    const spies = [
      vi.spyOn(console, 'log').mockImplementation(push),
      vi.spyOn(console, 'warn').mockImplementation(push),
      vi.spyOn(console, 'error').mockImplementation(push),
    ];
    return { lines, restore: () => spies.forEach((s) => s.mockRestore()) };
  }

  it('carries the request context on every line', () => {
    const c = capture();
    log.with({ rid: 'r-1', w: 'pms-web' }).with({ sess: '3f9a1b2c' }).warn('x.y', { count: 1 });
    c.restore();
    expect(c.lines).toEqual([{ level: 'warn', event: 'x.y', rid: 'r-1', w: 'pms-web', sess: '3f9a1b2c', count: 1 }]);
  });

  it('writes the §15.1 summary line with its keys intact', () => {
    const c = capture();
    log.request({ rid: 'r-2', w: 'pms-web', route: 'POST /api/v1/records/:id/submit', status: 200, ms: 41, q: 3, rr: 31, rw: 14, code: null, batch: 'B-04', sess: '3f9a1b2c99ffee' });
    log.request({ rid: 'r-3', w: 'pms-jobs', route: 'cron', status: null, ms: 7, q: 5, rr: 5, rw: 0, code: 'QUOTA_EXHAUSTED', batch: null, sess: null });
    c.restore();
    const [web, tick] = c.lines;
    expect(web).toMatchObject({
      level: 'info',
      event: 'request',
      rid: 'r-2',
      w: 'pms-web',
      route: 'POST /api/v1/records/:id/submit',
      status: 200,
      ms: 41,
      q: 3,
      rr: 31,
      rw: 14,
      code: null,
      batch: 'B-04',
      sess: '3f9a1b2c',
    });
    expect(String(web?.t)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Object.values(web ?? {})).not.toContain('[redacted]');
    expect(tick).toMatchObject({ level: 'warn', event: 'tick', code: 'QUOTA_EXHAUSTED', status: null, sess: null });
  });

  it('logs an AppError at its class level as code and reason only', () => {
    const c = capture();
    log.failure('batch.failed', new AppError('CONFLICT_STATE', { details: { guard: 'not_draft' }, reason: 'guard:not_draft' }));
    log.failure('net.failed', new AppError('UPSTREAM_UNAVAILABLE'));
    c.restore();
    expect(c.lines).toEqual([
      { level: 'info', event: 'batch.failed', code: 'CONFLICT_STATE', reason: 'guard:not_draft' },
      { level: 'warn', event: 'net.failed', code: 'UPSTREAM_UNAVAILABLE' },
    ]);
  });

  it('logs a bug as INTERNAL with its type and stack frames, never its message', () => {
    const c = capture();
    log.failure('request.failed', new TypeError('CANARY-message-7f3a'), { rid: 'r-4' });
    c.restore();
    const [line] = c.lines;
    expect(line).toMatchObject({ level: 'error', event: 'request.failed', rid: 'r-4', code: 'INTERNAL', reason: 'unhandled', error: 'TypeError' });
    expect(String(line?.stack)).toMatch(/^at /);
    expect(JSON.stringify(line)).not.toContain('CANARY');
  });

  it('PII canary: content under sensitive keys and smuggled objects never reach the output', () => {
    const c = capture();
    const canary = 'CANARY-pii-7f3a';
    const sensitive = ['displayName', 'workEmail', 'noteText', 'commentBody', 'contentCt', 'sessionToken', 'authorization', 'cookie', 'password', 'clientSecret'];
    log.with(Object.fromEntries(sensitive.map((k) => [k, canary]))).info('canary', {
      ...Object.fromEntries(sensitive.map((k) => [`x_${k}`, canary])),
      record: { body: canary } as unknown as string,
      list: [canary] as unknown as string,
      big: 10n as unknown as number,
    });
    c.restore();
    expect(JSON.stringify(c.lines)).not.toContain(canary);
    expect(c.lines[0]).toMatchObject({ record: '[dropped]', list: '[dropped]', big: '[dropped]' });
  });
});
