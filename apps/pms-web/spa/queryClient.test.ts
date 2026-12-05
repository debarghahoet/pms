import { MutationObserver, QueryObserver, focusManager, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from './queryClient.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

/** Watch one query the way a mounted component does, until it settles. */
async function watch(queryFn: () => Promise<string>) {
  const client = createQueryClient();
  const observer = new QueryObserver(client, { queryKey: ['q'], queryFn });
  const unsubscribe = observer.subscribe(() => {});
  await vi.advanceTimersByTimeAsync(0);
  return { client, observer, unsubscribe };
}

describe('query client (11 §11.19)', () => {
  it('never retries a failed read: pauses and network errors are shown, not hidden by retries', async () => {
    const queryFn = vi.fn(() => Promise.reject(new Error('down')));
    const { observer, unsubscribe } = await watch(queryFn);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult().status).toBe('error');
    unsubscribe();
  });

  it('never retries a failed write', async () => {
    const mutationFn = vi.fn(() => Promise.reject(new Error('down')));
    const observer = new MutationObserver(createQueryClient(), { mutationFn });
    await expect(observer.mutate()).rejects.toThrow('down');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mutationFn).toHaveBeenCalledTimes(1);
  });

  it('does not refetch in the background when the window regains focus or the network returns', async () => {
    const queryFn = vi.fn(() => Promise.resolve('data'));
    const { unsubscribe } = await watch(queryFn);
    expect(queryFn).toHaveBeenCalledTimes(1);
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(queryFn).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('sends a write when it is pressed, even offline, and never later on reconnect', async () => {
    onlineManager.setOnline(false);
    const mutationFn = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const observer = new MutationObserver(createQueryClient(), { mutationFn });
    await expect(observer.mutate()).rejects.toThrow('Failed to fetch');
    expect(mutationFn).toHaveBeenCalledTimes(1);
    onlineManager.setOnline(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mutationFn).toHaveBeenCalledTimes(1);
  });

  it('tries a read offline too, so its failure shows instead of a silent wait', async () => {
    onlineManager.setOnline(false);
    const queryFn = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const { observer, unsubscribe } = await watch(queryFn);
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult()).toMatchObject({ status: 'error', fetchStatus: 'idle' });
    unsubscribe();
  });
});
