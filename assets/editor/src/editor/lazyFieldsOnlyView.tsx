import type { FC } from 'react';
import { lazyPart } from '@/components/shared/lazyPart';
import { ReloadNotice } from '@/components/shared/ReloadNotice';

const Failed: FC = () => (
  <main className="flex flex-1 items-center justify-center p-6">
    <div className="max-w-md">
      <ReloadNotice />
    </div>
  </main>
);

/** The form employees get in `fields_only` mode; nobody else downloads it. */
export const FieldsOnlyView = lazyPart<object>(
  () => import('./FieldsOnlyView').then((m) => m.FieldsOnlyView),
  { loading: () => <main className="flex-1" aria-busy="true" />, failed: Failed },
);
