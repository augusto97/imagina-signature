import { useEffect, useState, type FC } from 'react';
import { onAnnounce } from '@admin/utils/announce';

/**
 * The region `announce()` writes to. It has to be on the page before
 * the text arrives: screen readers ignore a region that appears with its
 * text already inside.
 */
export const LiveRegion: FC = () => {
  const [message, setMessage] = useState('');

  useEffect(() => {
    let timer: number | undefined;
    const forget = onAnnounce((next) => {
      // Emptied first, so the same text twice is read twice.
      setMessage('');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(next), 60);
    });
    return () => {
      forget();
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <div role="status" className="sr-only" data-live-region="">
      {message}
    </div>
  );
};
