import { useLayoutEffect, useMemo, useRef, useState, type FC } from 'react';
import { TemplatePreviewFrame } from '@/editor/templates/TemplateGallery';
import { previewTemplateHtml, type PreviewOptions } from '@/editor/templates/templatePreview';
import { readSchema } from '@/services/reconcile';
import { __ } from '@/i18n/helpers';

interface Props {
  /** A signature or template design (`json_content`), any schema version. */
  content: unknown;
  /** Accessible name of the preview. */
  title: string;
  /** Tallest the preview gets, in px; long signatures are cropped. */
  maxHeight: number;
  options?: PreviewOptions;
}

const REAL_VALUES: PreviewOptions = { samples: false };

/** A stored version drawn by the real compiler, scaled to the width it is given. */
export const SignaturePreview: FC<Props> = ({ content, title, maxHeight, options = REAL_VALUES }) => {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const schema = useMemo(() => readSchema(content), [content]);
  const html = useMemo(
    () => (schema ? previewTemplateHtml(schema, {}, options) : null),
    [schema, options],
  );

  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const measure = (): void => {
      if (node.clientWidth > 0) setWidth(node.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} className="flex w-full justify-center">
      {html && schema ? (
        <TemplatePreviewFrame
          html={html}
          width={schema.canvas.width}
          boxWidth={width}
          boxHeight={maxHeight}
          autoHeight
          minHeight={80}
          title={title}
        />
      ) : (
        <p className="p-4 text-center text-[12px] text-[var(--text-secondary)]">
          {__('This version is empty or can’t be shown.')}
        </p>
      )}
    </div>
  );
};
