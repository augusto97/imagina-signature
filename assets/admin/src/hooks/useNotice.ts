import { useCallback, useState } from 'react';
import type { NoticeData } from '@admin/components/Notice';

/** State for one `<Notice>`: `fail` shows why an action was refused. */
export function useNotice(): {
  notice: NoticeData | null;
  show: (notice: NoticeData | null) => void;
  fail: (message: string) => void;
  dismiss: () => void;
} {
  const [notice, show] = useState<NoticeData | null>(null);
  const fail = useCallback((message: string) => show({ message, tone: 'error' }), []);
  const dismiss = useCallback(() => show(null), []);
  return { notice, show, fail, dismiss };
}
