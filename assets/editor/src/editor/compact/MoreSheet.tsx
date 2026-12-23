import type { FC } from 'react';
import {
  Bookmark,
  ChevronRight,
  History,
  Palette,
  Redo2,
  Save,
  type LucideIcon,
} from 'lucide-react';
import { getConfig } from '@/bridge/apiClient';
import { redoChange } from '@/editor/blockActions';
import { CanvasDataToggle } from '@/editor/topbar/CanvasDataToggle';
import { DeviceSwitcher } from '@/editor/topbar/DeviceSwitcher';
import { SignatureNameInput, SignatureStatusSelect } from '@/editor/topbar/SignatureFields';
import { openHistory, useSave } from '@/editor/topbar/useSave';
import { VersionPill } from '@/editor/topbar/VersionPill';
import { __ } from '@/i18n/helpers';
import { persistence } from '@/services/persistence';
import { useEditorStore } from '@/stores/editorStore';
import { useHistoryStore } from '@/stores/historyStore';
import { useEditPolicy } from '@/stores/linkStore';

/** What the desktop top bar has and the phone's doesn't: name, status, views and the rest. */
export const MoreSheet: FC = () => {
  const openModal = useEditorStore((s) => s.openModal);
  const openSheet = useEditorStore((s) => s.openSheet);
  const closeSheet = useEditorStore((s) => s.closeSheet);
  const canRedo = useHistoryStore((s) => s.canRedo());
  const policy = useEditPolicy();
  const { state, save } = useSave();
  const hasRow = persistence.currentId() > 0;

  return (
    <div className="flex flex-col gap-5 px-4 pb-6 pt-4">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(230px,100%),1fr))] gap-3">
        <div>
          <label htmlFor="imgsig-name" className="is-field-label">
            {__('Signature name')}
          </label>
          <SignatureNameInput id="imgsig-name" className="" />
        </div>
        {!policy.enforced && (
          <div>
            <label htmlFor="imgsig-status" className="is-field-label">
              {__('Status')}
            </label>
            <SignatureStatusSelect id="imgsig-status" className="" />
            <p className="mt-1 text-[12px] leading-snug text-[var(--text-secondary)]">
              {__('Only signatures marked Ready are sent to Gmail, Outlook and install links.')}
            </p>
          </div>
        )}
      </div>

      {!policy.fieldsOnly && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(230px,100%),1fr))] gap-3">
          <div>
            <p className="is-field-label">{__('Screen size')}</p>
            <DeviceSwitcher wide />
          </div>
          <div>
            <p className="is-field-label">{__('Canvas content')}</p>
            <CanvasDataToggle wide />
          </div>
        </div>
      )}

      <ul className="-mx-4 border-y border-[var(--border-default)]">
        <Row
          icon={Save}
          label={__('Save now')}
          disabled={state === 'saving'}
          onClick={() => void save()}
        />
        <Row icon={Redo2} label={__('Redo')} disabled={!canRedo} onClick={redoChange} />
        {!policy.fieldsOnly && (
          <Row
            icon={Palette}
            label={__('Font, colors and width')}
            onClick={() => openSheet('canvas')}
            opens
          />
        )}
        <Row
          icon={History}
          label={__('Version history')}
          disabled={!hasRow}
          onClick={() => {
            closeSheet();
            void openHistory();
          }}
          opens
        />
        {getConfig().capabilities?.manage_templates && (
          <Row
            icon={Bookmark}
            label={__('Save as template')}
            onClick={() => {
              closeSheet();
              openModal('save-as-template');
            }}
            opens
          />
        )}
      </ul>
      <p className="text-center">
        <VersionPill />
      </p>
    </div>
  );
};

const Row: FC<{
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  opens?: boolean;
}> = ({ icon: Icon, label, onClick, disabled, opens }) => (
  <li className="border-b border-[var(--border-default)] last:border-b-0">
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-[50px] w-full items-center gap-3 px-4 text-left text-[14px] text-[var(--text-primary)] active:bg-[var(--bg-hover)] disabled:cursor-default disabled:opacity-45"
    >
      <Icon size={19} strokeWidth={1.8} className="text-[var(--text-secondary)]" aria-hidden="true" />
      <span className="flex-1">{label}</span>
      {opens && (
        <ChevronRight size={16} className="text-[var(--text-muted)] rtl:-scale-x-100" aria-hidden="true" />
      )}
    </button>
  </li>
);
