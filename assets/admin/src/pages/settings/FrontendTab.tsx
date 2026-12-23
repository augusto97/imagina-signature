import { useEffect, useState, type FC } from 'react';
import { Globe, Save } from 'lucide-react';
import { Button } from '@admin/components/Button';
import { Spinner } from '@admin/components/Spinner';
import { apiCall, ApiError } from '@admin/api';
import { __ } from '@admin/i18n';
import type { FrontendAccess } from '@admin/types';
import {
  Banner,
  Field,
  type Flash,
  Loading,
  NewTabLink,
  Panel,
  PanelFooter,
  Section,
  Toggle,
} from './_shared';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Frontend access tab — controls the public-facing /<slug>/ route
 * that lets non-admin users (e.g. subscribers) edit their own
 * signatures without entering wp-admin.
 *
 * The form is just three controls:
 *   - Enabled toggle (master switch).
 *   - URL slug (text input + permalink preview).
 *   - Role checkboxes (which WP roles receive imgsig_use_signatures).
 *
 * Save round-trips via PATCH /admin/frontend-access. The backend
 * applies cap sync + rewrite flush automatically; the React side
 * just renders whatever the server returns.
 */
export const FrontendTab: FC = () => {
  const [state, setState] = useState<FrontendAccess | null>(null);
  const [slugDraft, setSlugDraft] = useState('');
  const [busy, setBusy] = useState<'idle' | 'saving'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);

  useEffect(() => {
    void apiCall<FrontendAccess>('/admin/frontend-access')
      .then((s) => {
        setState(s);
        setSlugDraft(s.slug);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (state === null && !error) {
    return <Loading />;
  }

  if (state === null) {
    return error ? <Banner type="error" message={error} onDismiss={() => setError(null)} /> : null;
  }

  const toggleRole = (slug: string): void => {
    setState((prev) =>
      prev === null
        ? prev
        : {
            ...prev,
            roles: prev.roles.includes(slug)
              ? prev.roles.filter((r) => r !== slug)
              : [...prev.roles, slug],
          },
    );
  };

  const setEnabled = (enabled: boolean): void => {
    setState((prev) => (prev === null ? prev : { ...prev, enabled }));
  };

  const onSave = async (): Promise<void> => {
    if (state === null) return;
    const slug = slugDraft.trim().toLowerCase();
    if (!SLUG_REGEX.test(slug)) {
      setSlugError(__('Slug must be lowercase letters, numbers, and dashes only.'));
      return;
    }

    setBusy('saving');
    setFlash(null);
    try {
      const next = await apiCall<FrontendAccess>('/admin/frontend-access', {
        method: 'PATCH',
        body: {
          enabled: state.enabled,
          slug,
          roles: state.roles,
        },
      });
      setState(next);
      setSlugDraft(next.slug);
      setFlash({ type: 'success', message: __('Frontend access saved.') });
    } catch (e) {
      const message = e instanceof ApiError ? e.message : (e as Error).message;
      setFlash({ type: 'error', message });
    } finally {
      setBusy('idle');
    }
  };

  return (
    <div className="space-y-4">
      {flash && (
        <Banner type={flash.type} message={flash.message} onDismiss={() => setFlash(null)} />
      )}
      {error && <Banner type="error" message={error} onDismiss={() => setError(null)} />}

      <Panel>
        <Section
          title={__('Public access')}
          description={__(
            'Expose the editor on a public-facing URL so users without wp-admin access (e.g. subscribers) can manage their own signatures. Each user only sees the signatures they own.',
          )}
        >
          <Toggle
            checked={state.enabled}
            onChange={setEnabled}
            label={__('Enable frontend access')}
            hint={__(
              'When off the URL returns a 404. Capabilities granted below stay on the assigned roles even when off, so logged-in users with the cap can still access the wp-admin path.',
            )}
          />
        </Section>

        <Section
          title={__('URL slug')}
          description={__(
            'First path segment under the site root. The editor will be reachable at the URL shown below.',
          )}
        >
          <Field
            label={__('Slug')}
            hint={__('Lowercase letters, numbers, and dashes only.')}
            error={slugError}
          >
            <input
              type="text"
              value={slugDraft}
              onChange={(e) => {
                setSlugDraft(e.target.value);
                setSlugError(null);
              }}
              placeholder="signatures"
              className="font-mono"
            />
          </Field>
          <div className="flex items-center gap-2 rounded-md border border-dashed border-[var(--border-default)] bg-[var(--bg-panel-soft)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
            <Globe size={14} aria-hidden className="shrink-0 text-[var(--text-muted)]" />
            <code className="min-w-0 break-all font-mono text-[var(--text-primary)]">
              {state.dashboard_url}
            </code>
            {state.enabled && (
              <NewTabLink href={state.dashboard_url} className="ms-auto shrink-0 py-1">
                {__('Open')}
              </NewTabLink>
            )}
          </div>
        </Section>

        <Section
          title={__('Roles with access')}
          description={__(
            'Roles selected here receive the imgsig_use_signatures capability. Administrators always have access; deselecting them here has no effect.',
          )}
        >
          <ul className="space-y-1.5">
            {state.available_roles.map((role) => {
              const checked = state.roles.includes(role.slug) || role.slug === 'administrator';
              const disabled = role.slug === 'administrator';
              return (
                <li key={role.slug}>
                  <label
                    className={`flex items-center gap-2 rounded-md border border-transparent px-2 py-1.5 transition-colors ${
                      disabled ? '' : 'cursor-pointer hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleRole(role.slug)}
                    />
                    <span className="text-[13px] text-[var(--text-primary)]">{role.label}</span>
                    <code className="ms-auto font-mono text-[11.5px] text-[var(--text-muted)]">
                      {role.slug}
                    </code>
                  </label>
                </li>
              );
            })}
          </ul>
        </Section>

        <PanelFooter>
          <Button
            variant="primary"
            onClick={() => void onSave()}
            disabled={busy !== 'idle'}
            icon={busy === 'saving' ? <Spinner size={12} /> : <Save size={14} />}
          >
            {__('Save')}
          </Button>
        </PanelFooter>
      </Panel>
    </div>
  );
};
