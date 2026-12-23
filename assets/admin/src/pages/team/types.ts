/**
 * REST shapes of the team console (1.3.0) — `GET /admin/team`.
 */

export type GmailState = 'not_configured' | 'never' | 'pushed' | 'outdated' | 'failed' | 'skipped';
export type OutlookState = 'not_configured' | 'never' | 'delivered' | 'outdated';
export type InstallState = 'none' | 'invited' | 'opened' | 'installed' | 'outdated';

/** `state` filter of `GET /admin/team`. */
export type TeamStateFilter =
  | 'all'
  | 'attention'
  | 'address_held'
  | 'no_signature'
  | 'draft'
  | 'gmail_failed'
  | 'outdated'
  | 'not_in_use'
  | 'waiting'
  | 'up_to_date'
  | 'not_installed'
  | 'install_outdated';

/** The one status of a person (1.5.0): the first thing that applies, worst first. */
export type TeamStatus =
  | 'address_held'
  | 'no_signature'
  | 'draft'
  | 'gmail_failed'
  | 'outdated'
  | 'waiting'
  | 'not_installed'
  | 'up_to_date';

export interface TeamPrimary {
  id: number;
  name: string;
  status: 'draft' | 'ready' | 'archived';
  template_id: number | null;
  template_name?: string;
  link: 'linked' | 'copy' | 'none';
  updated_at: string;
  /** Chosen with "Make primary" (else the most recently updated). */
  marked: boolean;
}

/** One row of `GET /admin/team`. */
export interface TeamRow {
  id: number;
  display_name: string;
  email: string;
  roles: string[];
  groups: Array<{ id: number; name: string; color: string }>;
  avatar: string;
  can_use: boolean;
  signature_count: number;
  status: TeamStatus;
  /** The person set this address themselves; nothing is deployed to it until approved (1.3.2). */
  address_hold: { from: string; to: string; at: string } | null;
  primary: TeamPrimary | null;
  gmail: { state: GmailState; at: string | null; message: string };
  outlook: { state: OutlookState; at: string | null };
  install: {
    state: InstallState;
    invited_at: string | null;
    opened_at: string | null;
    installed_at: string | null;
    client: string | null;
    reminders: number;
  };
}

export interface TeamSummary {
  users: number;
  with_signature: number;
  without_signature: number;
  gmail_pushed: number;
  gmail_failed: number;
  outlook_delivered: number;
  installed: number;
  install_outdated: number;
  not_installed: number;
  /** People whose address awaits approval (1.3.2). */
  address_held: number;
  /** One of these three for everyone (1.5.0); they add up to `users`. */
  attention: number;
  not_in_use: number;
  up_to_date: number;
  /** Reasons to need attention, with the four above. */
  draft: number;
  outdated: number;
  /** Signatures (of anyone) the server is about to draw again. */
  updating: number;
}

export interface TeamChannels {
  gmail: { configured: boolean; auto_push: boolean };
  outlook: { enabled: boolean };
}

/** `GET /admin/team`. */
export interface TeamResponse {
  items: TeamRow[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
  summary: TeamSummary;
  channels: TeamChannels;
}

/** `POST /admin/team/selection` (1.5.0): everyone a filter found, kept by the server. */
export interface TeamSelectionResponse {
  selection: string;
  total: number;
  with_signature: number;
  address_held: number;
}

/** One row of `POST /admin/deploy/gmail/push` → `results`. */
export interface GmailPushRow {
  user_id: number;
  status: string;
  email: string;
  name: string;
  message: string;
  error?: string;
  error_code?: string;
  google?: string;
  help_url?: string;
  send_as?: string[];
}
