import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ApiError } from '@admin/api';
import { BatchButtons, BatchProgress } from '@admin/components/BatchProgress';
import { LiveRegion } from '@admin/components/LiveRegion';
import { useBatch } from '@admin/hooks/useBatch';
import { retryDelay, runBatches, type BatchPage } from '@admin/utils/batch';

const now = (): Promise<void> => Promise.resolve();

describe('runBatches', () => {
  it('asks for one batch after another until nobody is left', async () => {
    const asked: number[] = [];
    const end = await runBatches<BatchPage>({
      request: async (offset) => {
        asked.push(offset);
        return { next_offset: offset < 100 ? offset + 50 : null };
      },
      onPage: () => {},
      shouldStop: () => false,
      sleep: now,
    });
    expect(asked).toEqual([0, 50, 100]);
    expect(end).toEqual({ offset: null, error: null });
  });

  it('repeats the same batch when the connection drops, and goes on', async () => {
    const asked: number[] = [];
    let failures = 2;
    const end = await runBatches<BatchPage>({
      request: async (offset) => {
        asked.push(offset);
        if (offset === 50 && failures-- > 0) throw new TypeError('Failed to fetch');
        return { next_offset: offset < 50 ? 50 : null };
      },
      onPage: () => {},
      shouldStop: () => false,
      sleep: now,
    });
    expect(asked).toEqual([0, 50, 50, 50]);
    expect(end.error).toBeNull();
  });

  it('gives up after a few tries and says where to continue', async () => {
    const end = await runBatches<BatchPage>({
      request: async (offset) => {
        if (offset === 50) throw new ApiError('x', 'Server down', 503);
        return { next_offset: 50 };
      },
      onPage: () => {},
      shouldStop: () => false,
      sleep: now,
    });
    expect(end).toMatchObject({ offset: 50, error: { message: 'Server down' } });
  });

  it('stops between batches, keeping what was done', async () => {
    let stop = false;
    const end = await runBatches<BatchPage>({
      request: async (offset) => ({ next_offset: offset + 50 }),
      onPage: () => {
        stop = true;
      },
      shouldStop: () => stop,
      sleep: now,
    });
    expect(end).toEqual({ offset: 50, error: null });
  });

  it('only repeats what repeating can fix', () => {
    expect(retryDelay(new TypeError('network'), 0)).toBe(2);
    expect(retryDelay(new ApiError('x', '', 500), 1)).toBe(5);
    expect(retryDelay(new ApiError('x', '', 403), 0)).toBeNull();
    expect(retryDelay(new ApiError('x', '', 410), 0)).toBeNull();
    expect(retryDelay(new TypeError('network'), 3)).toBeNull();
  });
});

interface Page extends BatchPage {
  done: number;
}

const Demo = ({ request }: { request: (offset: number) => Promise<Page> }) => {
  const batch = useBatch<Page>(() => {});
  return (
    <>
      <LiveRegion />
      <button type="button" onClick={() => batch.start(request)}>
        Go
      </button>
      <BatchProgress
        status={batch.status}
        processed={50}
        total={100}
        waiting={batch.waiting}
        error={batch.error}
        failed={1}
        summary="1 failed"
      />
      <BatchButtons
        status={batch.status}
        onStop={batch.stop}
        onResume={batch.resume}
        onClose={() => {}}
      />
    </>
  );
};

describe('useBatch', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const settle = (): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(50)));

  it('stops after the batch on its way, continues from there and doesn’t end in green', async () => {
    const asked: number[] = [];
    let release: (page: Page) => void = () => {};
    render(
      <Demo
        request={(offset) => {
          asked.push(offset);
          return new Promise((resolve) => {
            release = resolve;
          });
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    release({ next_offset: 50, done: 50 });
    await settle();
    expect(screen.getByText('Stopped at 50 of 100 people')).toBeInTheDocument();
    expect(asked).toEqual([0]);

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    release({ next_offset: null, done: 50 });
    await settle();
    expect(asked).toEqual([0, 50]);
    expect(screen.getByText('Finished, but not for everyone')).toBeInTheDocument();
  });

  it('asks before the tab is closed only while it runs', async () => {
    render(<Demo request={() => new Promise(() => {})} />);
    const leave = (): boolean => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(leave()).toBe(true);
  });
});
