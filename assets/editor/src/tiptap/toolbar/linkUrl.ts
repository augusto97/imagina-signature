/**
 * What people type as a link, turned into an address an email client
 * opens: `acme.com` → `https://acme.com`, `me@acme.com` → `mailto:…`,
 * `+57 300 123 4567` → `tel:…`. Field tokens (`{{website}}`) stay as they
 * are. Null when it can't be one.
 */
export function linkUrl(typed: string): string | null {
  const text = typed.trim();
  if (/^(https?:\/\/|mailto:|tel:)\S/i.test(text)) return text;
  if (/^\{\{[\w.-]+\}\}$/.test(text)) return text;
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(text)) return `mailto:${text}`;
  if (/^\+?[\d\s().-]{7,}$/.test(text)) return `tel:${text.replace(/[^\d+]/g, '')}`;
  if (/^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(text)) return `https://${text}`;
  return null;
}
