/**
 * Activity log entries as sentences ("Ana sent 12 signatures to Gmail").
 * Pure: the page only renders what these return.
 */

import { __, _n } from '@admin/i18n';
import type { ActivityEntry, Person } from './types';

/** Filter options → `action` prefixes of `GET /admin/activity`. */
export function activityKinds(): Array<{ value: string; label: string }> {
  return [
    { value: '', label: __('Everything') },
    { value: 'signature.', label: __('Signatures') },
    { value: 'template.', label: __('Templates') },
    { value: 'gmail.', label: __('Gmail') },
    { value: 'outlook.', label: __('Outlook') },
    { value: 'invitations.', label: __('Invitations') },
    { value: 'group.,profile.,address.', label: __('People and groups') },
    { value: 'settings.', label: __('Settings') },
    { value: 'background.', label: __('Problems in the background') },
  ];
}

function personName(person: Person | null, erased: boolean, nobody: string): string {
  if (!person) return erased ? __('Someone whose data was erased') : nobody;
  return person.name || __('A deleted account (#%s)', String(person.id));
}

function text(entry: ActivityEntry, key: string): string {
  const value = entry.context[key];
  return typeof value === 'string' ? value : '';
}

function count(entry: ActivityEntry, key: string): number {
  const value = entry.context[key];
  return typeof value === 'number' ? value : 0;
}

/**
 * Why pushes / invitations were left out or failed, by reason code:
 * `PushResult`, `InvitationQueue::REASON_*` and `GmailException` codes.
 */
const REASONS: Record<string, () => string> = {
  has_problems: () => __('the signature has something to fix'),
  not_drawn: () => __('the signature is empty or couldn’t be generated'),
  no_signature: () => __('no signature'),
  draft: () => __('the signature is still a draft'),
  no_email: () => __('no valid email address'),
  no_access: () => __('no longer has access'),
  no_user: () => __('the user no longer exists'),
  user_not_found: () => __('the user no longer exists'),
  address_held: () => __('address waiting for approval'),
  domain_not_allowed: () => __('address of another domain'),
  already_installed: () => __('already installed'),
  mail_failed: () => __('the email could not be sent'),
  not_configured: () => __('Gmail is not connected'),
  forbidden: () => __('Google didn’t allow it'),
  delegation_missing: () => __('the permission in Google Workspace is missing'),
  invalid_client: () => __('Google didn’t accept the connection'),
  invalid_key: () => __('Google didn’t accept the connection'),
  token_refused: () => __('Google didn’t accept the connection'),
  credentials_unreadable: () => __('the connection with Google has to be set up again'),
  api_disabled: () => __('the Gmail API is turned off'),
  mail_disabled: () => __('they have no Gmail'),
  send_as_not_found: () => __('the address doesn’t exist in Gmail'),
  too_long: () => __('the signature is too long for Gmail'),
  rate_limited: () => __('Google asked to go slower'),
  network: () => __('Google didn’t answer'),
  server_error: () => __('Google didn’t answer'),
};

/** "Not ready" means something else in each channel. */
function reasonText(entry: ActivityEntry, code: string): string | undefined {
  if (code === 'not_ready') {
    return entry.action.startsWith('invitations.')
      ? REASONS.not_drawn?.()
      : REASONS.has_problems?.();
  }
  return REASONS[code]?.();
}

const TASKS: Record<string, () => string> = {
  gmail_push: () => __('sending signatures to Gmail'),
  gmail_sync: () => __('doing the daily Gmail check'),
  invitations: () => __('sending invitations'),
  reminders: () => __('sending reminders'),
  template_propagation: () => __('updating signatures with their template'),
  group_templates: () => __('giving the template of a group to its members'),
  html_refresh: () => __('updating signatures with the latest details'),
  upgrade: () => __('updating the database'),
  maintenance: () => __('doing the daily maintenance'),
};

const STORAGES: Record<string, () => string> = {
  media_library: () => __('the Media Library'),
  s3: () => __('an external storage'),
  url_only: () => __('web addresses only'),
};

const SETTINGS: Record<string, (who: string) => string> = {
  brand_kit: (who) => __('%s changed the brand kit', who),
  compliance_footer: (who) => __('%s changed the legal footer', who),
  banner_campaigns: (who) => __('%s changed the campaigns', who),
  profile_fields: (who) => __('%s changed the profile fields', who),
};

/** The main sentence. */
export function activitySentence(entry: ActivityEntry): string {
  const who = personName(entry.actor, entry.context.actor_erased === true, __('The plugin'));
  const whom = personName(entry.subject, entry.context.subject_erased === true, __('someone'));
  const name = text(entry, 'name');

  switch (entry.action) {
    case 'signature.edited_on_behalf':
      return __('%1$s edited %2$s’s signature', who, whom);
    case 'signature.trashed':
      return __('%1$s moved %2$s’s signature “%3$s” to the trash', who, whom, name);
    case 'signature.restored':
      return __('%1$s restored %2$s’s signature “%3$s”', who, whom, name);
    case 'signature.deleted':
      return __('%1$s deleted %2$s’s signature “%3$s”', who, whom, name);

    case 'template.created':
      return __('%1$s created the template “%2$s”', who, name);
    case 'template.design_changed':
      return __('%1$s changed the design of the template “%2$s”', who, name);
    case 'template.updated':
      return __('%1$s changed the details of the template “%2$s”', who, name);
    case 'template.trashed':
      return __('%1$s moved the template “%2$s” to the trash', who, name);
    case 'template.restored':
      return __('%1$s restored the template “%2$s”', who, name);
    case 'template.deleted':
      return __('%1$s deleted the template “%2$s”', who, name);
    case 'template.assigned': {
      if (entry.subject) return __('%1$s assigned the template “%2$s” to %3$s', who, name, whom);
      const done = count(entry, 'done');
      return _n(
        '%1$s assigned the template “%2$s” to %3$s person',
        '%1$s assigned the template “%2$s” to %3$s people',
        done,
        who,
        name,
        String(done),
      );
    }

    case 'settings.storage': {
      const to = text(entry, 'to');
      return to !== '' && to !== text(entry, 'from')
        ? __('%1$s now saves images in %2$s', who, (STORAGES[to] ?? (() => to))())
        : __('%s changed the storage settings', who);
    }
    case 'settings.frontend_access': {
      const changed = Array.isArray(entry.context.changed) ? entry.context.changed : [];
      if (!changed.includes('enabled')) return __('%s changed the public page', who);
      return entry.context.enabled === true
        ? __('%s turned the public page on', who)
        : __('%s turned the public page off', who);
    }

    case 'gmail.connected':
      return __('%s connected Gmail', who);
    case 'gmail.disconnected':
      return __('%s disconnected Gmail', who);
    case 'gmail.settings_changed':
      return __('%s changed the Gmail settings', who);
    case 'gmail.pushed': {
      const pushed = count(entry, 'pushed');
      if (pushed === 0) {
        return entry.subject
          ? __('%1$s couldn’t send %2$s’s signature to Gmail', who, whom)
          : __('%s couldn’t send the signatures to Gmail', who);
      }
      if (entry.subject) return __('%1$s sent %2$s’s signature to Gmail', who, whom);
      return _n(
        '%1$s sent %2$s signature to Gmail',
        '%1$s sent %2$s signatures to Gmail',
        pushed,
        who,
        String(pushed),
      );
    }

    case 'outlook.enabled':
      return __('%s turned the Outlook add-in on', who);
    case 'outlook.disabled':
      return __('%s turned the Outlook add-in off', who);
    case 'outlook.key_regenerated':
      return __('%s created a new key for the Outlook add-in', who);

    case 'address.held':
      return entry.actor && entry.subject && entry.actor.id !== entry.subject.id
        ? __('%1$s changed %2$s’s email address, which waits for approval', who, whom)
        : __('%s changed their own email address, which waits for approval', whom);
    case 'address.approved':
      return __('%1$s approved %2$s’s email address', who, whom);

    case 'invitations.sent':
    case 'invitations.reminders_sent': {
      const sent = count(entry, 'sent');
      return entry.action === 'invitations.sent'
        ? _n('%1$s sent %2$s invitation', '%1$s sent %2$s invitations', sent, who, String(sent))
        : _n('%1$s sent %2$s reminder', '%1$s sent %2$s reminders', sent, who, String(sent));
    }

    case 'group.created':
      return __('%1$s created the group “%2$s”', who, name);
    case 'group.updated':
      return __('%1$s changed the group “%2$s”', who, name);
    case 'group.deleted':
      return __('%1$s deleted the group “%2$s”', who, name);
    case 'group.members_changed':
      return __('%1$s changed who is in the group “%2$s”', who, name);
    case 'profile.imported': {
      const rows = count(entry, 'updated') + count(entry, 'created');
      return _n(
        '%1$s imported the details of %2$s person',
        '%1$s imported the details of %2$s people',
        rows,
        who,
        String(rows),
      );
    }

    case 'background.failed': {
      const task = text(entry, 'task');
      return __('Something failed while %s', (TASKS[task] ?? (() => task))());
    }

    default: {
      const setting = SETTINGS[entry.action.replace(/^settings\./, '')];
      return setting ? setting(who) : `${who}: ${entry.action}`;
    }
  }
}

/** Second line: what was left out and why. '' when there is nothing to add. */
export function activityNote(entry: ActivityEntry): string {
  const parts: string[] = [];

  if (entry.action === 'group.members_changed') {
    const added = count(entry, 'added');
    const removed = count(entry, 'removed');
    if (added > 0) parts.push(_n('%s person added', '%s people added', added, String(added)));
    if (removed > 0)
      parts.push(_n('%s person removed', '%s people removed', removed, String(removed)));
    return parts.join(' · ');
  }

  const failed = count(entry, 'failed');
  const skipped = count(entry, 'skipped');
  if (failed > 0)
    parts.push(_n('Failed for %s person', 'Failed for %s people', failed, String(failed)));
  if (skipped > 0)
    parts.push(_n('%s person left out', '%s people left out', skipped, String(skipped)));
  if (entry.context.cancelled === true) parts.push(__('stopped before the end'));

  const reasons = entry.context.reasons;
  if (reasons && typeof reasons === 'object') {
    const known = Object.keys(reasons)
      .map((code) => reasonText(entry, code))
      .filter((label): label is string => Boolean(label));
    if (known.length > 0) parts.push(__('Reasons: %s', Array.from(new Set(known)).join('; ')));
  }
  return parts.join(' · ');
}
