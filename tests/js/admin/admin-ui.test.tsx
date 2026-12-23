import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ActionMenu } from '@admin/components/ActionMenu';
import { ConfirmDialog } from '@admin/components/ConfirmDialog';
import { Layout } from '@admin/components/Layout';
import { Field, Toggle } from '@admin/pages/settings/_shared';
import { SettingsPage } from '@admin/pages/SettingsPage';
import { TemplateThumbnail } from '@admin/pages/templates/TemplateThumbnail';

vi.mock('@admin/pages/templates/TemplateVersionPreview', () => ({
  TemplateVersionPreview: () => <p>drawing</p>,
}));

/** A window narrower than every breakpoint. */
function phone(): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((media: string) => ({
      matches: false,
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

beforeEach(() => {
  (globalThis as unknown as { IMGSIG_ADMIN_CONFIG: unknown }).IMGSIG_ADMIN_CONFIG = {
    page: 'signatures',
    userId: 1,
    capabilities: { use: true, manage_templates: true, manage_storage: true, manage_team: true },
    apiBase: 'http://localhost/api',
    restNonce: 'n',
    locale: 'en_US',
    pluginUrl: 'http://localhost/plugin',
    wpAdminUrl: 'http://localhost/wp-admin/',
    urls: { signatures: '/sig', templates: '/tpl', settings: '/set', editor: '/ed?id=__ID__' },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 200 })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Layout', () => {
  it('keeps the navigation behind a menu on a phone and gives the focus back', async () => {
    phone();
    render(<Layout>content</Layout>);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getAllByRole('main')).toHaveLength(1);

    const button = screen.getByRole('button', { name: 'Menu' });
    button.focus();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(dialog).toContainElement(screen.getByRole('link', { name: 'My Signatures' }));

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });

  it('shows it on a wide screen', () => {
    render(<Layout>content</Layout>);
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
    expect(screen.getByRole('link', { name: /Skip to/ })).toHaveAttribute('href', '#imgsig-main');
  });
});

describe('ActionMenu', () => {
  const items = (onSelect: () => void) => [
    { key: 'a', label: 'Edit', icon: null, href: '/edit' },
    { key: 'b', label: 'Copy link', icon: null, onSelect },
    { key: 'c', label: 'Delete', icon: null, onSelect, disabled: true },
  ];

  it('works with the keyboard', () => {
    const onSelect = vi.fn();
    render(<ActionMenu label="Actions for Ana" items={items(onSelect)} />);
    const button = screen.getByRole('button', { name: 'Actions for Ana' });
    button.focus();
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
    fireEvent.click(document.activeElement!);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    fireEvent.click(document.activeElement!);
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('closes with Escape without closing the dialog behind', () => {
    const outside = vi.fn();
    render(
      <div onKeyDown={outside}>
        <ActionMenu label="Actions" items={items(vi.fn())} />
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(outside).not.toHaveBeenCalled();
  });
});

describe('Field', () => {
  it('ties the label, the help and the error to the control', () => {
    const { rerender } = render(
      <Field label="Slug" hint="Lowercase letters">
        <input type="text" />
      </Field>,
    );
    const input = screen.getByRole('textbox', { name: 'Slug' });
    expect(input).toHaveAccessibleDescription('Lowercase letters');
    expect(input).not.toHaveAttribute('aria-invalid', 'true');

    rerender(
      <Field label="Slug" hint="Lowercase letters" error="It is already in use">
        <input type="text" />
      </Field>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('It is already in use');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(/It is already in use/);
  });

  it('reads the help of a checkbox as its description, not as its name', () => {
    render(<Toggle checked={false} onChange={() => {}} label="Daily sync" hint="Once a day" />);
    expect(screen.getByRole('checkbox', { name: 'Daily sync' })).toHaveAccessibleDescription(
      'Once a day',
    );
  });
});

describe('ConfirmDialog', () => {
  it('starts on Cancel and can’t be closed while it works', () => {
    const onCancel = vi.fn();
    const props = { open: true, title: 'Delete it?', confirmLabel: 'Delete', onCancel };
    const { rerender } = render(
      <ConfirmDialog {...props} onConfirm={() => {}}>
        <p>It can’t be undone.</p>
      </ConfirmDialog>,
    );
    expect(screen.getByRole('alertdialog', { name: 'Delete it?' })).toHaveAccessibleDescription(
      'It can’t be undone.',
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    rerender(
      <ConfirmDialog {...props} busy onConfirm={() => {}}>
        <p>It can’t be undone.</p>
      </ConfirmDialog>,
    );
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('Settings navigation', () => {
  it('is one list on a phone and the address keeps the section', async () => {
    phone();
    render(<SettingsPage />);
    const select = screen.getByRole('combobox', { name: 'Section' });
    await act(async () => {
      fireEvent.change(select, { target: { value: 'compliance' } });
    });
    expect(new URL(window.location.href).searchParams.get('tab')).toBe('compliance');
    expect(select).toHaveValue('compliance');
  });

  it('marks the open section beside the form', async () => {
    window.history.replaceState(null, '', '/?tab=branding');
    await act(async () => {
      render(<SettingsPage />);
    });
    expect(screen.getByRole('button', { name: 'Brand kit' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

describe('TemplateThumbnail', () => {
  it('keeps its place and is only drawn near the screen', async () => {
    let arrive: (entries: Array<{ isIntersecting: boolean }>) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof arrive) {
          arrive = callback;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    const { container } = render(<TemplateThumbnail content={{}} />);
    const box = container.firstElementChild!;
    expect(box).toHaveAttribute('data-thumbnail', 'waiting');
    expect(box).toHaveClass('h-40');
    act(() => arrive([{ isIntersecting: false }]));
    expect(box).toHaveAttribute('data-thumbnail', 'waiting');
    act(() => arrive([{ isIntersecting: true }]));
    expect(await screen.findByText('drawing')).toBeInTheDocument();
    expect(box).toHaveClass('h-40');
  });
});
