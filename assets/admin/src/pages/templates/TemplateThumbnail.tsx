import { lazy, Suspense, useEffect, useRef, useState, type FC } from 'react';
import { getConfig } from '@admin/api';
import { __ } from '@admin/i18n';
import { cn } from '@admin/utils/cn';

const Preview = lazy(() =>
  import('./TemplateVersionPreview').then((m) => ({ default: m.TemplateVersionPreview })),
);

/** Tallest a design is drawn, in px: the box below minus its padding. */
const HEIGHT = 144;
/** Drawn a bit before it is on screen. */
const AHEAD = '300px 0px';

/**
 * How a template looks. The box has its final height from the start and
 * the design is only drawn when it gets close to the screen: a page with
 * fifty templates loads a handful of images and nothing moves.
 */
export const TemplateThumbnail: FC<{ content: unknown }> = ({ content }) => {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  // The design knows its height once its frame loads: until then it is
  // hidden, so it appears centred instead of jumping there.
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const node = box.current;
    if (!node || near || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: AHEAD },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [near]);

  // The name and the description say what it is: the drawing is decoration.
  return (
    <div
      ref={box}
      aria-hidden
      data-thumbnail={near ? 'drawn' : 'waiting'}
      className="flex h-40 items-center justify-center overflow-hidden border-b border-[var(--border-default)] bg-white p-2"
    >
      {near && (
        <div
          className={cn('w-full', !loaded && 'invisible [&_p]:visible')}
          onLoadCapture={() => setLoaded(true)}
        >
          <Suspense fallback={null}>
            <Preview
              content={content}
              pluginUrl={getConfig().pluginUrl ?? ''}
              title={__('Preview')}
              maxHeight={HEIGHT}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
};
