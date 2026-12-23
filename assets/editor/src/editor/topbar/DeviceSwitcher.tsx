import type { FC } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { useDevice, useDeviceStore } from '@/stores/deviceStore';
import { __ } from '@/i18n/helpers';
import { ToggleGroup } from './ToggleGroup';

/**
 * 2-button device switcher for the canvas preview width. The active
 * value is stored in {@link useDeviceStore} so the canvas + preview
 * modal can read it directly.
 */
export const DeviceSwitcher: FC<{ wide?: boolean }> = ({ wide }) => {
  const device = useDevice();
  const setDevice = useDeviceStore((s) => s.setDevice);

  return (
    <ToggleGroup
      label={__('Screen size')}
      wide={wide}
      options={[
        {
          id: 'desktop',
          label: __('Desktop'),
          icon: Monitor,
          active: device === 'desktop',
          onPick: () => setDevice('desktop'),
        },
        {
          id: 'mobile',
          label: __('Mobile'),
          icon: Smartphone,
          active: device === 'mobile',
          onPick: () => setDevice('mobile'),
        },
      ]}
    />
  );
};
