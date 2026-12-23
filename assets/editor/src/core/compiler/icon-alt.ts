import type { StyleDeclarations } from './css';

/**
 * Typography for the alt text of an icon.
 *
 * The cells icons sit in are `font-size:0;line-height:0` (no stray gap
 * around the image), which an `<img>` inherits: with images blocked,
 * its alt text ("Email", "LinkedIn") was 0 px tall. These declarations
 * on the image itself make it readable again; they change nothing while
 * the image shows.
 */
export function iconAltStyle(size: number, color: string): StyleDeclarations {
  return {
    'font-size': '10px',
    'line-height': `${size}px`,
    color,
  };
}
