import { useEffect, useState, type FC, type ReactNode } from 'react';
import { FileSignature, Menu, X } from 'lucide-react';
import { useDialogFocus } from '@shared/useDialogFocus';
import { BackgroundWork } from './BackgroundWork';
import { LiveRegion } from './LiveRegion';
import { NavLinks, SidebarNav } from './SidebarNav';
import { getConfig } from '@admin/api';
import { WIDE, useMediaQuery } from '@admin/hooks/useMediaQuery';
import { __ } from '@admin/i18n';
import type { AdminConfig } from '@admin/types';

const MAIN_ID = 'imgsig-main';

interface Props {
  children: ReactNode;
}

/**
 * Top-level admin layout: a menu column beside the page, or below 900 px
 * a bar with a button that opens the same menu as a drawer.
 *
 * The current page key comes from the bootstrap config (which mirrors
 * the wp-admin URL the user clicked) so the menu can highlight it.
 */
export const Layout: FC<Props> = ({ children }) => {
  const { page } = getConfig();
  const wide = useMediaQuery(WIDE);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden min-[900px]:flex-row">
      {wide ? (
        <SidebarNav page={page}>
          <SkipLink />
        </SidebarNav>
      ) : (
        <MenuBar page={page} />
      )}
      <main
        id={MAIN_ID}
        tabIndex={-1}
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden bg-[var(--bg-primary)] min-[900px]:overflow-hidden"
      >
        <BackgroundWork />
        {children}
      </main>
      <LiveRegion />
    </div>
  );
};

const SkipLink: FC = () => (
  <a
    href={`#${MAIN_ID}`}
    className="sr-only focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-[120] focus:rounded-lg focus:bg-[var(--accent)] focus:px-4 focus:py-2.5 focus:text-[13px] focus:font-semibold focus:text-white"
  >
    {__('Skip to content')}
  </a>
);

/** Phones and tablets: the plugin's name and the button that opens the menu. */
const MenuBar: FC<{ page: AdminConfig['page'] }> = ({ page }) => {
  const [open, setOpen] = useState(false);
  const close = (): void => setOpen(false);
  const panel = useDialogFocus(open, close);

  // Coming back with the browser's Back button restores the page as it
  // was left, with the drawer over it.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent): void => {
      if (event.persisted) setOpen(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--border-default)] bg-[var(--bg-sidebar)] px-2">
        <SkipLink />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-[13.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <Menu size={20} strokeWidth={1.9} aria-hidden />
          {__('Menu')}
        </button>
        <span className="ms-auto flex min-w-0 items-center gap-2 pe-2 text-[13.5px] font-semibold tracking-tight text-[var(--text-primary)]">
          <span
            aria-hidden
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-white"
          >
            <FileSignature size={15} strokeWidth={2} />
          </span>
          <span className="truncate">{__('Imagina Signatures')}</span>
        </span>
      </header>

      {open && (
        <div className="fixed inset-0 z-[110] flex bg-slate-900/40" onClick={close}>
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={__('Menu')}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="is-drawer flex h-full w-[min(300px,85vw)] flex-col bg-[var(--bg-sidebar)] shadow-[var(--shadow-lg)]"
          >
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-default)] pe-2 ps-5">
              <span className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                {__('Imagina Signatures')}
              </span>
              <button
                type="button"
                onClick={close}
                aria-label={__('Close menu')}
                data-autofocus=""
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
            <NavLinks page={page} />
          </div>
        </div>
      )}
    </>
  );
};
