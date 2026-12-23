import type { WorkOverview } from '@admin/services/backgroundWork';

export type CheckStatus = 'ok' | 'info' | 'warning' | 'error';

/** One check of `GET /admin/status` (`SystemStatus`). */
export interface StatusCheck {
  id: string;
  status: CheckStatus;
  label: string;
  detail: string;
  /** For the hosting provider; only sent to who can manage the server. */
  technical?: string;
  action?: { label: string; url?: string; run?: 'checks' | 'retry_upgrade' };
}

export interface StatusResponse {
  checks: StatusCheck[];
  /** Unix time of the last network checks, 0 = never. */
  checked_at: number;
  cron: WorkOverview['cron'];
}

export interface Person {
  id: number;
  /** '' when the account no longer exists. */
  name: string;
}

/** One entry of `GET /admin/activity`. */
export interface ActivityEntry {
  id: number;
  action: string;
  created_at: string;
  actor: Person | null;
  subject: Person | null;
  object: { type: string; id: number };
  context: Record<string, unknown>;
}
