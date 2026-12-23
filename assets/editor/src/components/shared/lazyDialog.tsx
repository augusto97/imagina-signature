import type { FC } from 'react';
import { DialogLoading } from './DialogLoading';
import { lazyPart, type LazyPart } from './lazyPart';
import { ReloadDialog } from './ReloadNotice';

/** A dialog that is downloaded the first time it opens. */
export function lazyDialog<P extends { open: boolean }>(
  load: () => Promise<FC<P>>,
  onClose: (props: P) => () => void,
): LazyPart<P> {
  return lazyPart<P>(load, {
    when: ({ open }) => open,
    loading: DialogLoading,
    failed: (props) => <ReloadDialog onClose={onClose(props)} />,
  });
}
