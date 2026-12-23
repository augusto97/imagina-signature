import type { FC } from 'react';
import { Page } from '@admin/components/Page';
import { ProfileForm } from '@admin/components/ProfileForm';
import { __ } from '@admin/i18n';

/**
 * "My profile" — the signed-in user's employee data (job title, phones,
 * links, photo…). Served in wp-admin and on the public `/<slug>/` route
 * (`?view=profile`); every signature resolves these as `{{job_title}}`,
 * `{{phone}}`, …
 */
export const ProfilePage: FC = () => (
  <Page
    title={__('My profile')}
    description={__(
      'These details fill the matching fields of your signatures ({{job_title}}, {{phone}}, …). Open a signature again to see the new values.',
    )}
  >
    <div className="mx-auto max-w-3xl">
      <ProfileForm endpoint="/me/profile" />
    </div>
  </Page>
);
