/**
 * Team console row model: how each state of a `GET /admin/team` row is
 * shown, which filters exist and what they offer to do.
 * Pure — the components only render what these return.
 */

import { getConfig } from '@admin/api';
import { __, _n } from '@admin/i18n';
import { formatNumber } from '@admin/utils/format';
import { absoluteTime, relativeTime } from '@shared/relativeTime';
import type { TeamPrimary, TeamRow, TeamStateFilter, TeamSummary } from './types';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'muted';

/** What a status shows. */
export interface Pill {
  tone: Tone;
  label: string;
  /** When, or why it failed: "3 days ago". */
  detail: string;
  /** The exact date, on hover. */
  title?: string;
}

/** The API sends "Y-m-d H:i:s" UTC; very old records may hold seconds since 1970. */
function dateOf(value: string | null | undefined): string | null | undefined {
  return value && /^\d{9,11}$/.test(value) ? new Date(Number(value) * 1000).toISOString() : value;
}

function locale(): string | undefined {
  try {
    return getConfig().locale;
  } catch {
    return undefined;
  }
}

/** "3 days ago" ('' when empty). */
export function timeAgo(value: string | null | undefined): string {
  return relativeTime(dateOf(value), locale());
}

/** The exact moment in the viewer's time zone ('' when empty). */
export function exactly(value: string | null | undefined): string {
  return absoluteTime(dateOf(value), locale());
}

/** "Linked to Corporate" / "Copy of Corporate" / "Own design". */
export function linkLabel(primary: TeamPrimary): string {
  const template = primary.template_name || __('a template');
  if (primary.link === 'linked') return __('Linked to %s', template);
  if (primary.link === 'copy') return __('Copy of %s', template);
  return __('Own design');
}

/** Channels that already have the signature as it is now. */
function currentChannels(row: TeamRow): string {
  return [
    row.gmail.state === 'pushed' ? __('Gmail') : '',
    row.outlook.state === 'delivered' ? __('Outlook add-in') : '',
    row.install.state === 'installed' ? __('Installed by hand') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function waitingFor(row: TeamRow): string {
  if (row.gmail.state === 'outdated') return __('Gmail gets the change on its own');
  if (row.outlook.state === 'outdated') return __('Outlook updates with their next message');
  if (row.install.state === 'opened') {
    return __('Opened their link %s', timeAgo(row.install.opened_at));
  }
  return __('Invited %s', timeAgo(row.install.invited_at));
}

/** The person's one status, and the reason in a few words. */
export function statusPill(row: TeamRow): Pill {
  switch (row.status) {
    case 'address_held':
      return {
        tone: 'warning',
        label: __('Address to approve'),
        detail: row.address_hold?.from
          ? __('Changed from %s', row.address_hold.from)
          : __('Signed up with this address'),
      };
    case 'no_signature':
      return { tone: 'warning', label: __('No signature'), detail: '' };
    case 'draft':
      return {
        tone: 'warning',
        label: __('Draft'),
        detail: __('Not sent until it is marked as ready'),
      };
    case 'gmail_failed':
      return { tone: 'danger', label: __('Gmail failed'), detail: row.gmail.message };
    case 'outdated':
      return {
        tone: 'warning',
        label: __('Outdated'),
        detail:
          row.install.state === 'outdated'
            ? __('Installed before the latest change')
            : __('Gmail has an older version'),
      };
    case 'waiting':
      return { tone: 'info', label: __('Waiting'), detail: waitingFor(row) };
    case 'up_to_date':
      return { tone: 'success', label: __('Up to date'), detail: currentChannels(row) };
    default:
      return { tone: 'muted', label: __('Not sent yet'), detail: '' };
  }
}

export function gmailPill(row: TeamRow): Pill {
  if (row.gmail.state === 'not_configured') {
    return { tone: 'muted', label: __('Not connected'), detail: '' };
  }
  if (!row.primary) return { tone: 'muted', label: '—', detail: '' };
  const when = { detail: timeAgo(row.gmail.at), title: exactly(row.gmail.at) };
  switch (row.gmail.state) {
    case 'pushed':
      return { tone: 'success', label: __('Pushed'), ...when };
    case 'outdated':
      return {
        tone: 'warning',
        label: __('Outdated'),
        detail: row.gmail.message || (when.detail && __('Last pushed %s', when.detail)),
        title: when.title,
      };
    case 'failed':
      return { tone: 'danger', label: __('Failed'), detail: row.gmail.message, title: when.title };
    case 'skipped':
      return { tone: 'info', label: __('Skipped'), detail: row.gmail.message, title: when.title };
    default:
      return { tone: 'muted', label: __('Never pushed'), detail: '' };
  }
}

export function outlookPill(row: TeamRow): Pill {
  if (row.outlook.state === 'not_configured') {
    return { tone: 'muted', label: __('Add-in off'), detail: '' };
  }
  if (!row.primary) return { tone: 'muted', label: '—', detail: '' };
  const ago = timeAgo(row.outlook.at);
  const last = { detail: ago && __('Last fetched %s', ago), title: exactly(row.outlook.at) };
  switch (row.outlook.state) {
    case 'delivered':
      return { tone: 'success', label: __('In use'), ...last };
    case 'outdated':
      return { tone: 'warning', label: __('Outdated'), ...last };
    default:
      return { tone: 'muted', label: __('Not seen yet'), detail: '' };
  }
}

export function installPill(row: TeamRow): Pill {
  if (!row.primary) return { tone: 'muted', label: '—', detail: '' };
  const install = row.install;
  const at = (value: string | null): { detail: string; title: string } => ({
    detail: timeAgo(value),
    title: exactly(value),
  });
  switch (install.state) {
    case 'installed':
      return { tone: 'success', label: __('Installed'), ...at(install.installed_at) };
    case 'outdated':
      return {
        tone: 'warning',
        label: __('Outdated'),
        detail: __('Installed before the latest change — invite them again.'),
        title: exactly(install.installed_at),
      };
    case 'opened':
      return { tone: 'info', label: __('Opened'), ...at(install.opened_at) };
    case 'invited': {
      const invited = at(install.invited_at);
      return {
        tone: 'info',
        label: __('Invited'),
        title: invited.title,
        detail:
          install.reminders > 0
            ? _n(
                '%1$s · %2$s reminder',
                '%1$s · %2$s reminders',
                install.reminders,
                invited.detail,
                String(install.reminders),
              )
            : invited.detail,
      };
    }
    default:
      return { tone: 'muted', label: __('Not invited'), detail: '' };
  }
}

export interface FilterOption {
  value: TeamStateFilter;
  label: string;
}

/** The status filter, in groups. Labels translated at render time. */
export function stateFilters(): Array<{ group: string | null; options: FilterOption[] }> {
  return [
    { group: null, options: [{ value: 'all', label: __('Everyone') }] },
    {
      group: __('Need attention'),
      options: [
        { value: 'attention', label: __('Anything that needs attention') },
        ...attentionReasons(),
      ],
    },
    {
      group: __('Everything else'),
      options: [
        { value: 'not_in_use', label: __('Not in use yet') },
        { value: 'waiting', label: __('Waiting: invited or on its way') },
        { value: 'up_to_date', label: __('Up to date') },
      ],
    },
    {
      group: __('Installed by hand'),
      options: [
        { value: 'not_installed', label: __('Not installed by hand') },
        { value: 'install_outdated', label: __('Installed by hand, but outdated') },
      ],
    },
  ];
}

type Reason = Extract<
  TeamStateFilter,
  'address_held' | 'no_signature' | 'draft' | 'gmail_failed' | 'outdated'
>;

function attentionReasons(): Array<FilterOption & { value: Reason }> {
  return [
    { value: 'address_held', label: __('Address to approve') },
    { value: 'no_signature', label: __('Without a signature') },
    { value: 'draft', label: __('Signature is a draft') },
    { value: 'gmail_failed', label: __('Gmail refused it') },
    { value: 'outdated', label: __('Using an older version') },
  ];
}

export function isStateFilter(value: string | null): value is TeamStateFilter {
  return stateFilters().some(({ options }) => options.some((o) => o.value === value));
}

/** One big figure above the list; pressing it filters. */
export interface StatCard {
  filter: TeamStateFilter;
  label: string;
  value: string;
  tone: Tone;
}

export function statCards(summary: TeamSummary): StatCard[] {
  const card = (filter: TeamStateFilter, label: string, value: number, tone: Tone): StatCard => ({
    filter,
    label,
    value: formatNumber(value),
    tone: value > 0 ? tone : 'muted',
  });
  return [
    card('all', __('People'), summary.users, 'info'),
    card('attention', __('Need attention'), summary.attention, 'danger'),
    card('not_in_use', __('Not in use yet'), summary.not_in_use, 'info'),
    card('up_to_date', __('Up to date'), summary.up_to_date, 'success'),
  ];
}

/** Why people need attention, with how many; only the reasons there are. */
export function attentionBreakdown(
  summary: TeamSummary,
): Array<{ filter: TeamStateFilter; label: string; count: number }> {
  const counts: Record<Reason, number> = {
    address_held: summary.address_held,
    no_signature: summary.without_signature,
    draft: summary.draft,
    gmail_failed: summary.gmail_failed,
    outdated: summary.outdated,
  };
  return attentionReasons()
    .map(({ value, label }) => ({ filter: value, label, count: counts[value] }))
    .filter((reason) => reason.count > 0);
}

export type BulkAction = 'assign' | 'invite' | 'gmail' | 'approve';

/** What a filter means and the action that solves it for all its results. */
export interface Advice {
  text: string;
  action: BulkAction | null;
  /** Button for `count` people. */
  label: (count: number) => string;
}

export function adviceFor(state: TeamStateFilter): Advice | null {
  const count = (n: number): string => formatNumber(n);
  switch (state) {
    case 'address_held':
      return {
        text: __(
          'These people set their own address. Nothing is sent to Gmail or Outlook until you confirm it is really theirs.',
        ),
        action: 'approve',
        label: (n) => _n('Approve %s address', 'Approve %s addresses', n, count(n)),
      };
    case 'no_signature':
      return {
        text: __('Assign them a template: each one gets a signature with their own details.'),
        action: 'assign',
        label: (n) =>
          _n('Assign a template to %s person', 'Assign a template to %s people', n, count(n)),
      };
    case 'draft':
      return {
        text: __('A draft is never sent. Open it, check it and mark it as ready.'),
        action: null,
        label: () => '',
      };
    case 'gmail_failed':
      return {
        text: __('Each person shows the reason. Once it is fixed, send the signature again.'),
        action: 'gmail',
        label: (n) => _n('Try again with %s person', 'Try again with %s people', n, count(n)),
      };
    case 'outdated':
    case 'install_outdated':
      return {
        text: __('The signature changed after they got it. Invite them to install the new one.'),
        action: 'invite',
        label: (n) => _n('Invite %s person again', 'Invite %s people again', n, count(n)),
      };
    case 'not_in_use':
      return {
        text: __(
          'Their signature is ready, but it isn’t in their email yet. Send them their link to install it.',
        ),
        action: 'invite',
        label: (n) => _n('Invite %s person', 'Invite %s people', n, count(n)),
      };
    default:
      return null;
  }
}

/** Editor URL of the user's primary signature, or null. */
export function editorUrl(pattern: string, row: TeamRow): string | null {
  if (!row.primary || !pattern) return null;
  return pattern.replace('__ID__', String(row.primary.id));
}
