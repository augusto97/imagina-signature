/**
 * Structural equality that treats an empty array and an empty object as
 * the same value — PHP's JSON round trip can't tell them apart.
 */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  const emptyA = isEmptyContainer(a);
  const emptyB = isEmptyContainer(b);
  if (emptyA || emptyB) return emptyA && emptyB;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => sameJson(item, b[i]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ra = a as Record<string, unknown>;
    const rb = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(ra), ...Object.keys(rb)]);
    for (const key of keys) {
      if (!sameJson(ra[key], rb[key])) return false;
    }
    return true;
  }
  return false;
}

function isEmptyContainer(value: unknown): boolean {
  if (Array.isArray(value)) return value.length === 0;
  return value !== null && typeof value === 'object' && Object.keys(value).length === 0;
}
