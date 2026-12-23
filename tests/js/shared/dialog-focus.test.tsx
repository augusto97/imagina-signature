import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type FC } from 'react';
import { useDialogFocus } from '@shared/useDialogFocus';

const Dialog: FC<{
  name: string;
  onClose: () => void;
  auto?: boolean;
  children?: React.ReactNode;
}> = ({ name, onClose, auto, children }) => {
  const ref = useDialogFocus(true, onClose);
  return (
    <div ref={ref} role="dialog" aria-label={name} tabIndex={-1}>
      <button type="button">{`${name} first`}</button>
      <input aria-label={`${name} field`} autoFocus={auto} />
      <button type="button">{`${name} last`}</button>
      {children}
    </div>
  );
};

const Page: FC<{ auto?: boolean }> = ({ auto }) => {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOuter(true)}>
        open
      </button>
      {outer && (
        <Dialog name="outer" auto={auto} onClose={() => setOuter(false)}>
          <button type="button" onClick={() => setInner(true)}>
            ask
          </button>
          {inner && <Dialog name="inner" onClose={() => setInner(false)} />}
        </Dialog>
      )}
    </>
  );
};

const click = (name: string): void => {
  const button = screen.getByRole('button', { name });
  button.focus();
  fireEvent.click(button);
};
const press = (key: string, shiftKey = false): void => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key, shiftKey });
};

afterEach(cleanup);

describe('useDialogFocus', () => {
  it('moves the focus to the dialog, not to a button an Enter could press', () => {
    render(<Page />);
    click('open');
    expect(screen.getByRole('dialog', { name: 'outer' })).toHaveFocus();
  });

  it('respects autoFocus and still returns the focus to the opener', () => {
    render(<Page auto />);
    click('open');
    expect(screen.getByLabelText('outer field')).toHaveFocus();
    press('Escape');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'open' })).toHaveFocus();
  });

  it('keeps Tab inside', () => {
    render(<Page />);
    click('open');
    screen.getByRole('button', { name: 'ask' }).focus();
    press('Tab');
    expect(screen.getByRole('button', { name: 'outer first' })).toHaveFocus();
    press('Tab', true);
    expect(screen.getByRole('button', { name: 'ask' })).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    press('Tab');
    expect(screen.getByRole('button', { name: 'outer first' })).toHaveFocus();
  });

  it('does not count what a closed <details> hides as the last stop', () => {
    render(
      <Dialog name="outer" onClose={() => undefined}>
        <details>
          <summary>More</summary>
          <button type="button">hidden</button>
        </details>
      </Dialog>,
    );
    screen.getByText('More').focus();
    press('Tab');
    expect(screen.getByRole('button', { name: 'outer first' })).toHaveFocus();
  });

  it('Escape closes one dialog at a time', () => {
    render(<Page />);
    click('open');
    click('ask');
    expect(screen.getByRole('dialog', { name: 'inner' })).toHaveFocus();
    press('Escape');
    expect(screen.queryByRole('dialog', { name: 'inner' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ask' })).toHaveFocus();
    press('Escape');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'open' })).toHaveFocus();
  });
});
