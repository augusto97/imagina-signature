import { create } from 'zustand';
import { useIsPhone } from '@/hooks/useMediaQuery';

/** Preview device — controls the canvas width override for preview only. */
export type Device = 'desktop' | 'mobile';

interface DeviceState {
  /** What the user picked; null while they haven't (see {@link useDevice}). */
  device: Device | null;
  setDevice: (device: Device) => void;
}

export const useDeviceStore = create<DeviceState>((set) => ({
  device: null,
  setDevice: (device) => set({ device }),
}));

/** The device the canvas shows: the one picked, or the one in the user's hand. */
export function useDevice(): Device {
  const picked = useDeviceStore((s) => s.device);
  const phone = useIsPhone();
  return picked ?? (phone ? 'mobile' : 'desktop');
}
