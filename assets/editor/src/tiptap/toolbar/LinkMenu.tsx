import { useEffect, useId, useRef, useState, type FC } from 'react';
import type { Editor } from '@tiptap/react';
import { Link as LinkIcon } from 'lucide-react';
import { __ } from '@/i18n/helpers';
import { linkUrl } from './linkUrl';
import { ToolbarMenu } from './ToolbarMenu';

/**
 * Link of the selected text: type the address, or remove it. With
 * nothing selected the address itself is inserted as the linked text.
 */
export const LinkMenu: FC<{ editor: Editor }> = ({ editor }) => (
  <ToolbarMenu
    label={__('Link')}
    active={editor.isActive('link')}
    trigger={<LinkIcon size={14} />}
    width={248}
    plain
  >
    {(close) => <LinkForm editor={editor} onClose={close} />}
  </ToolbarMenu>
);

const LinkForm: FC<{ editor: Editor; onClose: () => void }> = ({ editor, onClose }) => {
  const current = (editor.getAttributes('link').href as string | undefined) ?? '';
  const [typed, setTyped] = useState(current);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => input.current?.select(), []);

  const apply = (): void => {
    const href = linkUrl(typed);
    if (href === null) {
      setFailed(true);
      input.current?.focus();
      return;
    }
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain
        .insertContent({
          type: 'text',
          text: typed.trim(),
          marks: [{ type: 'link', attrs: { href } }],
        })
        .run();
    } else {
      chain.extendMarkRange('link').setLink({ href }).run();
    }
    onClose();
  };

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block font-medium text-[var(--text-secondary)]">
        {__('Web address, email or phone')}
      </label>
      <input
        ref={input}
        id={id}
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        value={typed}
        placeholder="https://"
        aria-invalid={failed}
        aria-describedby={failed ? `${id}-error` : undefined}
        onChange={(e) => {
          setTyped(e.target.value);
          setFailed(false);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          apply();
        }}
      />
      {failed && (
        <p id={`${id}-error`} role="alert" className="text-red-700">
          {__('Write a full address, such as https://example.com or name@example.com.')}
        </p>
      )}
      <div className="flex justify-end gap-1.5">
        {current !== '' && (
          <button
            type="button"
            className="is-btn"
            onClick={() => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run();
              onClose();
            }}
          >
            {__('Remove link')}
          </button>
        )}
        <button type="button" className="is-btn is-btn-primary" onClick={apply}>
          {__('Apply')}
        </button>
      </div>
    </div>
  );
};
