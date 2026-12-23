import type { FC } from 'react';
import { Braces, UserRound } from 'lucide-react';
import { useCanvasDataStore } from '@/stores/canvasDataStore';
import { __ } from '@/i18n/helpers';
import { ToggleGroup } from './ToggleGroup';

/**
 * "Show data / Show fields" switch for the canvas. Data (default)
 * renders `{{variables}}` with their values — the user's profile, the
 * company brand kit and the signature's own variables — exactly as the
 * export will; Fields shows the raw tokens. Editing always happens in
 * the sidebar with the tokens. Remembered per user (see
 * {@link useCanvasDataStore}).
 */
export const CanvasDataToggle: FC<{ wide?: boolean }> = ({ wide }) => {
  const showData = useCanvasDataStore((s) => s.showData);
  const setShowData = useCanvasDataStore((s) => s.setShowData);

  return (
    <ToggleGroup
      label={__('Canvas content')}
      wide={wide}
      options={[
        {
          id: 'data',
          label: __('Show data'),
          short: __('Data'),
          icon: UserRound,
          active: showData,
          onPick: () => setShowData(true),
        },
        {
          id: 'fields',
          label: __('Show fields'),
          short: __('Fields'),
          icon: Braces,
          active: !showData,
          onPick: () => setShowData(false),
        },
      ]}
    />
  );
};
