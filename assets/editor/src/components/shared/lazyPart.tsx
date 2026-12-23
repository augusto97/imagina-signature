import { useEffect, useReducer, useRef, useState, type FC } from 'react';

/**
 * Parts of the editor that are downloaded when they are first needed.
 *
 * Unlike `React.lazy` + `Suspense`, a part that can't be downloaded (the
 * plugin was updated and the old files are gone, or the connection
 * dropped) renders its `failed` view instead of throwing, the next time
 * it is needed it is requested again, and once downloaded it renders at
 * once, without a blank frame.
 */

export type LazyPart<P extends object> = FC<P> & {
  /** Downloads the part ahead of time. Never rejects. */
  preload: () => Promise<void>;
};

interface Options<P extends object> {
  /** Shown while it downloads. */
  loading?: FC<P>;
  /** Shown when it can't be downloaded. */
  failed?: FC<P>;
  /** Nothing is downloaded or rendered until this is true once (e.g. a dialog's `open`). */
  when?: (props: P) => boolean;
}

const nothing = (): null => null;

export function lazyPart<P extends object>(
  load: () => Promise<FC<P>>,
  options: Options<P> = {},
): LazyPart<P> {
  const Loading = options.loading ?? nothing;
  const Failed = options.failed ?? nothing;
  const when = options.when ?? (() => true);

  let Loaded: FC<P> | null = null;
  let pending: Promise<void> | null = null;

  const request = (): Promise<void> => {
    pending ??= load().then(
      (component) => {
        Loaded = component;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  };

  const Part: FC<P> = (props) => {
    const wanted = when(props);
    const seen = useRef(false);
    if (wanted) seen.current = true;
    const [, rerender] = useReducer((n: number) => n + 1, 0);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      if (!wanted || Loaded) return undefined;
      let mounted = true;
      setFailed(false);
      request().then(
        () => mounted && rerender(),
        (error: unknown) => {
          console.error('Imagina Signatures: a part of the editor could not be loaded.', error);
          if (mounted) setFailed(true);
        },
      );
      return () => {
        mounted = false;
      };
    }, [wanted]);

    // Once shown it stays mounted, so it keeps its state between openings.
    if (Loaded) return seen.current ? <Loaded {...props} /> : null;
    if (!wanted) return null;
    return failed ? <Failed {...props} /> : <Loading {...props} />;
  };

  return Object.assign(Part, {
    preload: () => request().catch(() => undefined),
  });
}
