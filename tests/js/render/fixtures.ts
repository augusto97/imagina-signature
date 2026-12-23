import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect } from 'vitest';

/**
 * Parity fixtures: what the browser compiler writes, stored as JSON so
 * PHPUnit can check that the server's renderer (`src/Render/`) writes
 * exactly the same bytes.
 *
 * The committed file must match the current TypeScript code. After a
 * deliberate change to the compiler run
 *
 *     UPDATE_FIXTURES=1 npx vitest run tests/js/render
 *
 * and then make `vendor/bin/phpunit --filter Render` pass again.
 */
export function expectFixture(name: string, data: unknown): void {
  const file = resolve(__dirname, '../../fixtures/render', `${name}.json`);
  const text = `${JSON.stringify(data, null, '\t')}\n`;
  if (process.env.UPDATE_FIXTURES) writeFileSync(file, text);
  const stored = existsSync(file) ? readFileSync(file, 'utf8') : '';
  expect(stored === text, `${name}.json is out of date: run UPDATE_FIXTURES=1 npx vitest run tests/js/render`).toBe(
    true,
  );
}
