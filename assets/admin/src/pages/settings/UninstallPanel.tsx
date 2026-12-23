import { useEffect, useState, type FC } from 'react';
import { apiCall } from '@admin/api';
import { ConfirmDialog } from '@admin/components/ConfirmDialog';
import { __ } from '@admin/i18n';
import type { SiteSettings } from '@admin/types';
import { Banner, type Flash, Panel, Section, Toggle } from './_shared';

/**
 * What happens to the data when somebody deletes the plugin. Saved as
 * soon as it is switched; turning it on asks first.
 */
export const UninstallPanel: FC = () => {
  const [erase, setErase] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);

  useEffect(() => {
    let alive = true;
    apiCall<SiteSettings>('/admin/site-settings')
      .then((settings) => alive && setErase(settings.delete_data_on_uninstall === true))
      .catch((e: Error) => alive && setFlash({ type: 'error', message: e.message }));
    return () => {
      alive = false;
    };
  }, []);

  const save = async (next: boolean): Promise<void> => {
    setBusy(true);
    setFlash(null);
    try {
      const saved = await apiCall<SiteSettings>('/admin/site-settings', {
        method: 'PATCH',
        body: { delete_data_on_uninstall: next },
      });
      const on = saved.delete_data_on_uninstall === true;
      setErase(on);
      setFlash({
        type: 'success',
        message: on
          ? __('Saved. Deleting the plugin will erase everything.')
          : __('Saved. Deleting the plugin will keep everything.'),
      });
    } catch (e) {
      setFlash({ type: 'error', message: (e as Error).message });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <Panel>
      <Section
        title={__('If the plugin is deleted')}
        description={__('Updating or deactivating the plugin never erases anything.')}
      >
        <Toggle
          checked={erase === true}
          disabled={erase === null || busy}
          onChange={(on) => (on ? setAsking(true) : void save(false))}
          label={__('Erase everything when the plugin is deleted')}
          hint={__(
            'Off: deleting the plugin keeps every signature, template and setting, ready for when you install it again. On: deleting it erases them for good, with the uploaded files.',
          )}
        />
        {flash && (
          <Banner type={flash.type} message={flash.message} onDismiss={() => setFlash(null)} />
        )}
      </Section>

      <ConfirmDialog
        open={asking}
        title={__('Erase everything when the plugin is deleted?')}
        confirmLabel={__('Turn it on')}
        busy={busy}
        onConfirm={() => void save(true)}
        onCancel={() => setAsking(false)}
      >
        <p>
          {__(
            'Nothing is erased now. From then on, whoever deletes the plugin, even to install it again, erases for good:',
          )}
        </p>
        <ul className="list-disc space-y-1 ps-5">
          <li>{__('everyone’s signatures and their earlier versions')}</li>
          <li>{__('templates, groups, employee details and settings')}</li>
          <li>{__('uploaded images and files: those in emails already sent stop showing')}</li>
        </ul>
      </ConfirmDialog>
    </Panel>
  );
};
