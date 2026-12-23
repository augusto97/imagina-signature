import type { FC } from 'react';
import { useAnnouncerStore } from '@/stores/announcerStore';

export const Announcer: FC = () => {
  const { message, serial } = useAnnouncerStore();
  return (
    <div aria-live="polite" className="sr-only" data-imgsig-announcer="">
      <p key={serial}>{message}</p>
    </div>
  );
};
