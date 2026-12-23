import { describe, expect, it } from 'vitest';
import {
  adviceFor,
  attentionBreakdown,
  editorUrl,
  gmailPill,
  installPill,
  linkLabel,
  outlookPill,
  statCards,
  stateFilters,
  statusPill,
  timeAgo,
} from '@admin/pages/team/model';
import type { TeamRow, TeamSummary } from '@admin/pages/team/types';

function row(overrides: Partial<TeamRow> = {}): TeamRow {
  return {
    id: 7,
    display_name: 'María López',
    email: 'maria@acme.test',
    roles: ['author'],
    groups: [],
    avatar: '',
    can_use: true,
    signature_count: 1,
    status: 'up_to_date',
    address_hold: null,
    primary: {
      id: 70,
      name: 'Main',
      status: 'ready',
      template_id: 4,
      template_name: 'Corporate',
      link: 'linked',
      updated_at: '2026-11-05 10:00:00',
      marked: true,
    },
    gmail: { state: 'never', at: null, message: '' },
    outlook: { state: 'never', at: null },
    install: {
      state: 'none',
      invited_at: null,
      opened_at: null,
      installed_at: null,
      client: null,
      reminders: 0,
    },
    ...overrides,
  };
}

const summary: TeamSummary = {
  users: 10,
  with_signature: 8,
  without_signature: 2,
  gmail_pushed: 5,
  gmail_failed: 1,
  outlook_delivered: 4,
  installed: 2,
  install_outdated: 1,
  not_installed: 5,
  address_held: 0,
  attention: 3,
  not_in_use: 5,
  up_to_date: 2,
  draft: 0,
  outdated: 1,
  updating: 4,
};

describe('team console row model', () => {
  it('labels the primary signature’s link to its template', () => {
    expect(linkLabel(row().primary!)).toBe('Linked to Corporate');
    expect(linkLabel({ ...row().primary!, link: 'copy' })).toBe('Copy of Corporate');
    expect(linkLabel({ ...row().primary!, link: 'none', template_id: null })).toBe('Own design');
    expect(linkLabel({ ...row().primary!, template_name: '' })).toBe('Linked to a template');
  });

  it('shows every Gmail state, with the failure message', () => {
    expect(
      gmailPill(row({ gmail: { state: 'not_configured', at: null, message: '' } })).label,
    ).toBe('Not connected');
    expect(gmailPill(row()).label).toBe('Never pushed');
    expect(
      gmailPill(row({ gmail: { state: 'pushed', at: '2026-11-05 10:05:00', message: '' } })),
    ).toMatchObject({ tone: 'success', label: 'Pushed' });
    expect(
      gmailPill(row({ gmail: { state: 'failed', at: null, message: 'Delegation is missing.' } })),
    ).toMatchObject({ tone: 'danger', label: 'Failed', detail: 'Delegation is missing.' });
    expect(
      gmailPill(row({ gmail: { state: 'outdated', at: null, message: 'Has a problem' } })).detail,
    ).toBe('Has a problem');
    expect(
      gmailPill(row({ gmail: { state: 'skipped', at: null, message: 'Other domain' } })),
    ).toMatchObject({
      tone: 'info',
      detail: 'Other domain',
    });
  });

  it('shows the Outlook add-in and install link states', () => {
    expect(outlookPill(row({ outlook: { state: 'not_configured', at: null } })).label).toBe(
      'Add-in off',
    );
    expect(
      outlookPill(row({ outlook: { state: 'delivered', at: '2026-11-05 09:00:00' } })).tone,
    ).toBe('success');
    expect(outlookPill(row({ outlook: { state: 'outdated', at: null } })).label).toBe('Outdated');

    const install = row().install;
    expect(installPill(row()).label).toBe('Not invited');
    expect(
      installPill(
        row({ install: { ...install, state: 'invited', invited_at: '2026-11-01 08:00:00' } }),
      ).label,
    ).toBe('Invited');
    expect(
      installPill(
        row({
          install: {
            ...install,
            state: 'invited',
            invited_at: '2026-11-01 08:00:00',
            reminders: 2,
          },
        }),
      ).detail,
    ).toMatch(/2 reminder/);
    expect(installPill(row({ install: { ...install, state: 'opened' } })).label).toBe('Opened');
    expect(installPill(row({ install: { ...install, state: 'installed' } })).tone).toBe('success');
    expect(installPill(row({ install: { ...install, state: 'outdated' } })).tone).toBe('warning');
  });

  it('gives each person one status, with the reason', () => {
    const install = row().install;
    expect(
      statusPill(
        row({
          status: 'address_held',
          address_hold: { from: 'ana@acme.test', to: 'x@acme.test', at: '' },
        }),
      ),
    ).toMatchObject({ tone: 'warning', detail: 'Changed from ana@acme.test' });
    expect(
      statusPill(
        row({
          status: 'gmail_failed',
          gmail: { state: 'failed', at: null, message: 'No mailbox' },
        }),
      ),
    ).toMatchObject({ tone: 'danger', label: 'Gmail failed', detail: 'No mailbox' });
    expect(
      statusPill(row({ status: 'outdated', install: { ...install, state: 'outdated' } })).detail,
    ).toBe('Installed before the latest change');
    expect(
      statusPill(
        row({
          gmail: { state: 'pushed', at: null, message: '' },
          install: { ...install, state: 'installed' },
        }),
      ).detail,
    ).toBe('Gmail · Installed by hand');
    expect(statusPill(row({ status: 'not_installed' })).tone).toBe('muted');
  });

  it('never shows a raw timestamp', () => {
    const now = Math.floor(Date.now() / 1000);
    expect(timeAgo(String(now - 3 * 86400))).toBe('3 days ago');
    expect(timeAgo('')).toBe('');
    expect(
      installPill(
        row({
          install: { ...row().install, state: 'installed', installed_at: String(now - 7200) },
        }),
      ).detail,
    ).toBe('2 hours ago');
  });

  it('sums everyone up in cards and says why they need attention', () => {
    expect(statCards(summary).map((c) => [c.filter, c.value])).toEqual([
      ['all', '10'],
      ['attention', '3'],
      ['not_in_use', '5'],
      ['up_to_date', '2'],
    ]);
    expect(statCards({ ...summary, attention: 0 })[1]?.tone).toBe('muted');
    // Only the reasons there are, and they add up.
    expect(attentionBreakdown(summary).map((r) => [r.filter, r.count])).toEqual([
      ['no_signature', 2],
      ['gmail_failed', 1],
      ['outdated', 1],
    ]);
  });

  it('offers every status filter once', () => {
    const values = stateFilters().flatMap(({ options }) => options.map((o) => o.value));
    expect(values[0]).toBe('all');
    expect(new Set(values).size).toBe(values.length);
    expect(values).toHaveLength(12);
  });

  it('proposes the action that solves a filter', () => {
    expect(adviceFor('no_signature')).toMatchObject({ action: 'assign' });
    expect(adviceFor('gmail_failed')?.label(1)).toBe('Try again with 1 person');
    expect(adviceFor('address_held')?.label(1200)).toBe('Approve 1,200 addresses');
    expect(adviceFor('draft')?.action).toBeNull();
    expect(adviceFor('all')).toBeNull();
  });

  it('links to the editor for the primary signature', () => {
    expect(
      editorUrl(
        'https://x.test/wp-admin/admin.php?page=imagina-signatures-editor&id=__ID__',
        row(),
      ),
    ).toBe('https://x.test/wp-admin/admin.php?page=imagina-signatures-editor&id=70');
    expect(editorUrl('…&id=__ID__', row({ primary: null }))).toBeNull();
  });
});
