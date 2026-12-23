import { useMemo, type FC, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import type { AvatarBlock } from '@/core/schema/blocks';
import type { SignatureSchema } from '@/core/schema/signature';
import { replaceVariables, systemVariables } from '@/core/compiler/variables';
import { ImageUploadButton } from '@/core/blocks/image/ImageUploadButton';
import { __ } from '@/i18n/helpers';
import { useIsPhone } from '@/hooks/useMediaQuery';
import { cn } from '@/utils/cn';
import { TemplatePreviewFrame } from '@/editor/templates/TemplateGallery';
import { previewTemplateHtml } from '@/editor/templates/templatePreview';
import {
  detailPlaceholder,
  isPlaceholderImage,
  type DetailField,
} from '@/editor/templates/templateDetails';

interface DetailsFormProps {
  fields: DetailField[];
  /** Current values of the editable fields (signature variables). */
  values: Record<string, string>;
  /** The template's example values: shown as placeholders, never stored. */
  examples?: Record<string, string>;
  onChange: (key: string, value: string) => void;
  /** Avatar that shows `{{photo_url}}` — sizes and masks the photo upload. */
  photoAvatar?: AvatarBlock | null;
  /** Hint under "Your details" (default: what happens to blank fields). */
  ownHint?: string;
}

/**
 * The "Your details" form. Profile and brand-kit values are shown
 * read-only with where they come from; the signature's own fields are
 * editable, with the template's examples as placeholders. A blank
 * profile / brand-kit field can be filled in for this signature only.
 */
export const DetailsForm: FC<DetailsFormProps> = ({
  fields,
  values,
  examples = {},
  onChange,
  photoAvatar,
  ownHint,
}) => {
  const profile = fields.filter((f) => f.source === 'profile');
  const own = fields.filter((f) => f.source === 'signature');
  const company = fields.filter((f) => f.source === 'company');

  const row = (field: DetailField): ReactNode => (
    <DetailRow
      key={field.key}
      field={field}
      value={field.readOnly ? field.systemValue : (values[field.key] ?? '')}
      example={examples[field.key] ?? ''}
      onChange={(value) => onChange(field.key, value)}
      photoAvatar={photoAvatar}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      {profile.length > 0 && (
        <FieldGroup
          title={__('From your profile')}
          hint={__('Kept in sync with your WordPress profile.')}
        >
          {profile.map(row)}
        </FieldGroup>
      )}
      {own.length > 0 && (
        <FieldGroup
          title={__('Your details')}
          hint={ownHint ?? __('Fields you leave empty are left out of your signature.')}
        >
          {own.map(row)}
        </FieldGroup>
      )}
      {company.length > 0 && (
        <FieldGroup
          title={__('From your company')}
          hint={__('Set once for everyone in the brand kit.')}
        >
          {company.map(row)}
        </FieldGroup>
      )}
    </div>
  );
};

const FieldGroup: FC<{ title: string; hint: string; children: ReactNode }> = ({
  title,
  hint,
  children,
}) => (
  <section className="flex flex-col gap-2.5">
    <div>
      <h3 className="text-[12px] font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="text-[11px] text-[var(--text-muted)]">{hint}</p>
    </div>
    <div className="flex flex-col gap-2.5">{children}</div>
  </section>
);

interface DetailRowProps {
  field: DetailField;
  value: string;
  example: string;
  onChange: (value: string) => void;
  photoAvatar?: AvatarBlock | null;
}

const DetailRow: FC<DetailRowProps> = ({ field, value, example, onChange, photoAvatar }) => {
  const id = `imgsig-detail-${field.key}`;

  if (field.readOnly) {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="is-form-label text-[11px] font-medium text-[var(--text-secondary)]">
          {field.label}
        </label>
        <div className="relative">
          <input
            id={id}
            type="text"
            value={value}
            readOnly
            aria-readonly
            className="!pr-8 !text-[var(--text-secondary)]"
          />
          <Lock
            size={12}
            aria-hidden
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
          />
        </div>
      </div>
    );
  }

  if (field.input === 'photo') {
    return (
      <PhotoRow
        id={id}
        field={field}
        value={value}
        example={example}
        onChange={onChange}
        avatar={photoAvatar}
      />
    );
  }

  const blankSystem = field.source !== 'signature';
  const placeholder = detailPlaceholder(field.key, example);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="is-form-label text-[11px] font-medium text-[var(--text-secondary)]">
        {field.label}
      </label>
      <input
        id={id}
        // `tel` fields use a text input (inputMode keeps the phone keypad)
        // so they share the editor's input styling.
        type={field.input === 'tel' ? 'text' : field.input}
        inputMode={field.input === 'tel' ? 'tel' : undefined}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        aria-describedby={blankSystem ? `${id}-note` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {blankSystem && (
        <span id={`${id}-note`} className="text-[10.5px] text-[var(--text-muted)]">
          {field.source === 'profile'
            ? __('Not in your profile yet — saved with this signature only.')
            : __('Not in the brand kit yet — saved with this signature only.')}
        </span>
      )}
    </div>
  );
};

interface PhotoRowProps {
  id: string;
  field: DetailField;
  value: string;
  example: string;
  onChange: (value: string) => void;
  avatar?: AvatarBlock | null;
}

/**
 * Photo: a preview, an upload button (optimised, masked round when the
 * template's avatar is a circle) and a URL field. Until there is a
 * photo the template's stock portrait shows faded, as the example it
 * is: signatures without a photo ship without one.
 */
const PhotoRow: FC<PhotoRowProps> = ({ id, field, value, example, onChange, avatar }) => {
  // Signatures made by earlier versions may have the stock portrait stored.
  const stored = isPlaceholderImage(value) ? '' : value;
  const shown = stored || example || value;
  const isExample = stored === '' && shown !== '';
  const resolved = useMemo(() => replaceVariables(shown, systemVariables()).text, [shown]);
  const shape = avatar?.shape ?? 'circle';
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="is-form-label text-[11px] font-medium text-[var(--text-secondary)]">
        {field.label}
      </label>
      <div className="flex items-center gap-3">
        {/^https?:\/\//i.test(resolved) ? (
          <img
            src={resolved}
            alt=""
            width={44}
            height={44}
            className={cn(
              'h-11 w-11 shrink-0 border border-[var(--border-default)] object-cover',
              shape === 'circle' ? 'rounded-full' : 'rounded-lg',
              isExample && 'opacity-50',
            )}
          />
        ) : (
          <span aria-hidden className="h-11 w-11 shrink-0 rounded-full bg-[var(--bg-panel-soft)]" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <ImageUploadButton
              displayWidth={avatar?.size ?? 96}
              square
              circular={shape === 'circle'}
              filenameBase="photo"
              label={__('Upload photo')}
              onUploaded={(url) => onChange(url)}
            />
            {isExample && (
              <span className="text-[10.5px] text-[var(--text-muted)]">
                {__('Example photo — left out until you add yours')}
              </span>
            )}
          </div>
          <input
            id={id}
            type="url"
            value={stored}
            placeholder={__('…or paste an image URL')}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
};

/** Preview on phones: a strip above the form that shows all of the signature. */
const PHONE_PREVIEW = { width: 640, height: 168 };

interface DetailsPreviewProps {
  schema: SignatureSchema;
  /** The signature variables as they would be stored. */
  values: Record<string, string>;
  /** Fill blank fields with the template's examples (choosing a template). */
  examples?: boolean;
  /** Visible box, in CSS px. */
  width: number;
  height: number;
}

/**
 * Live preview of `schema` with `values` — the real profile and brand
 * kit (no samples), QR / vCard as placeholders until they are uploaded.
 */
export const DetailsPreview: FC<DetailsPreviewProps> = ({
  schema,
  values,
  examples = false,
  width,
  height,
}) => {
  const phone = useIsPhone();
  const html = useMemo(
    () =>
      previewTemplateHtml(examples ? schema : { ...schema, variables: {} }, values, {
        samples: false,
        examples,
      }),
    [schema, values, examples],
  );
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-[var(--border-default)] bg-white shadow-[var(--shadow-sm)]">
      <div className="flex items-center gap-1.5 border-b border-[var(--border-default)] bg-[var(--bg-panel-soft)] px-3 py-2 max-sm:sr-only">
        <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--border-strong)]" />
        <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--border-strong)]" />
        <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--border-strong)]" />
        <span className="ml-2 text-[11px] font-medium text-[var(--text-secondary)]">
          {__('Live preview')}
        </span>
      </div>
      <TemplatePreviewFrame
        html={html}
        width={schema.canvas?.width || 600}
        boxWidth={phone ? PHONE_PREVIEW.width : width}
        boxHeight={phone ? PHONE_PREVIEW.height : height}
        autoHeight
        minHeight={phone ? 0 : 180}
        contain={phone}
        title={__('Signature preview')}
      />
    </div>
  );
};
