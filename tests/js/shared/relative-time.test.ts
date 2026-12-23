import { describe, expect, it } from 'vitest';
import { absoluteTime, localeTag, parseUtc, relativeTime } from '@shared/relativeTime';

const now = new Date('2026-05-10T12:00:00Z');

describe('relativeTime', () => {
  it('reads API dates as UTC', () => {
    expect(parseUtc('2026-05-10 11:00:00')?.toISOString()).toBe('2026-05-10T11:00:00.000Z');
    expect(parseUtc('2026-05-10T11:00:00Z')?.toISOString()).toBe('2026-05-10T11:00:00.000Z');
    expect(parseUtc('')).toBeNull();
    expect(parseUtc('soon')).toBeNull();
  });

  it('uses the largest unit that fits', () => {
    expect(relativeTime('2026-05-10 11:59:40', 'en_US', now)).toBe('now');
    expect(relativeTime('2026-05-10 11:55:00', 'en_US', now)).toBe('5 minutes ago');
    expect(relativeTime('2026-05-10 09:30:00', 'en_US', now)).toBe('2 hours ago');
    expect(relativeTime('2026-05-09 10:00:00', 'en_US', now)).toBe('yesterday');
    expect(relativeTime('2025-01-01 00:00:00', 'en_US', now)).toBe('last year');
  });

  it('never talks about the future when clocks disagree', () => {
    expect(relativeTime('2026-05-10 12:00:30', 'en_US', now)).toBe('now');
  });

  it('follows the WordPress language', () => {
    expect(relativeTime('2026-05-10 11:55:00', 'es_ES', now)).toBe('hace 5 minutos');
    expect(localeTag('de_DE_formal')).toBe('de-DE');
    expect(localeTag('ast')).toBe('ast');
    expect(localeTag('')).toBeUndefined();
    expect(relativeTime(null, 'es_ES', now)).toBe('');
    expect(absoluteTime(null)).toBe('');
  });
});
