import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { FC } from 'react';
import { lazyPart } from '@/components/shared/lazyPart';
import { lazyDialog } from '@/components/shared/lazyDialog';

/** Parts downloaded on demand, including when their file is gone. */

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const Hello: FC<{ name: string }> = ({ name }) => <p>Hello {name}</p>;

describe('lazyPart', () => {
  it('shows the loading view, then the part with its latest props', async () => {
    const Part = lazyPart<{ name: string }>(() => Promise.resolve(Hello), {
      loading: () => <p>One moment</p>,
    });
    const view = render(<Part name="Ana" />);
    expect(screen.getByText('One moment')).toBeTruthy();
    view.rerender(<Part name="Luz" />);
    expect(await screen.findByText('Hello Luz')).toBeTruthy();
  });

  it('renders at once after preload(), and downloads only once', async () => {
    const load = vi.fn(() => Promise.resolve(Hello));
    const Part = lazyPart<{ name: string }>(load);
    await Part.preload();
    render(<Part name="Ana" />);
    expect(screen.getByText('Hello Ana')).toBeTruthy();
    await Part.preload();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shows the failed view and asks again the next time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const load = vi
      .fn<() => Promise<FC<{ name: string }>>>()
      .mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'))
      .mockResolvedValue(Hello);
    const Part = lazyPart<{ name: string }>(load, { failed: () => <p>Reload</p> });
    render(<Part name="Ana" />);
    expect(await screen.findByText('Reload')).toBeTruthy();
    cleanup();
    render(<Part name="Ana" />);
    expect(await screen.findByText('Hello Ana')).toBeTruthy();
  });
});

describe('lazyDialog', () => {
  const Dialog: FC<{ open: boolean; onClose: () => void }> = ({ open }) =>
    open ? <p>Dialog</p> : null;

  it('is not downloaded before it opens', async () => {
    const load = vi.fn(() => Promise.resolve(Dialog));
    const Part = lazyDialog(load, (p) => p.onClose);
    const view = render(<Part open={false} onClose={() => undefined} />);
    expect(load).not.toHaveBeenCalled();
    view.rerender(<Part open onClose={() => undefined} />);
    expect(await screen.findByText('Dialog')).toBeTruthy();
  });

  it('offers to reload when its file is gone, and can be closed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onClose = vi.fn();
    const Part = lazyDialog<{ open: boolean; onClose: () => void }>(
      () => Promise.reject(new Error('404')),
      (p) => p.onClose,
    );
    render(<Part open onClose={onClose} />);
    expect(await screen.findByRole('button', { name: 'Save and reload' })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Reload to continue' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onClose).toHaveBeenCalled();
  });
});
