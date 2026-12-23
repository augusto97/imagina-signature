import type { FC } from 'react';
import { Layout } from '@admin/components/Layout';
import { SignaturesPage } from '@admin/pages/SignaturesPage';
import { TemplatesPage } from '@admin/pages/TemplatesPage';
import { SettingsPage } from '@admin/pages/SettingsPage';
import { ProfilePage } from '@admin/pages/ProfilePage';
import { GroupsPage } from '@admin/pages/GroupsPage';
import { TeamPage } from '@admin/pages/TeamPage';
import { StatusPage } from '@admin/pages/StatusPage';
import { getConfig } from '@admin/api';

export const App: FC = () => {
  const { page } = getConfig();

  return (
    <Layout>
      {page === 'signatures' && <SignaturesPage />}
      {page === 'templates' && <TemplatesPage />}
      {page === 'settings' && <SettingsPage />}
      {page === 'profile' && <ProfilePage />}
      {page === 'groups' && <GroupsPage />}
      {page === 'team' && <TeamPage />}
      {page === 'status' && <StatusPage />}
    </Layout>
  );
};
