import type { FC, ReactNode } from 'react';
import { Topbar } from './Topbar';

interface Props {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Frame of every page: header and content.
 *
 * On wide screens the header stays and only the content scrolls; below
 * 900 px everything scrolls together (the scroller is the layout's
 * `<main>`), so the header doesn't take a third of a phone.
 */
export const Page: FC<Props> = ({ title, description, actions, children }) => (
  <div className="flex min-h-full flex-col min-[900px]:h-full min-[900px]:min-h-0 min-[900px]:flex-1">
    <Topbar title={title} description={description} actions={actions} />
    <div className="min-w-0 flex-1 p-4 min-[900px]:overflow-auto min-[900px]:p-6">{children}</div>
  </div>
);
