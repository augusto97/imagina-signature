import { afterEach, describe, expect, it } from 'vitest';
import { getConfig } from '@/bridge/apiClient';
import { showInAddressBar } from '@/services/editorAddress';

const start = window.location.href;
const at = (path: string): void => window.history.replaceState(null, '', path);
const now = (): string => window.location.pathname + window.location.search;

afterEach(() => {
  window.history.replaceState(null, '', start);
  delete getConfig().frontendContext;
});

describe('showInAddressBar', () => {
  it('uses ?id= in wp-admin', () => {
    at('/wp-admin/admin.php?page=imagina-signatures-editor');
    showInAddressBar(27);
    expect(now()).toBe('/wp-admin/admin.php?page=imagina-signatures-editor&id=27');
    showInAddressBar(0);
    expect(now()).toBe('/wp-admin/admin.php?page=imagina-signatures-editor');
  });

  it('uses the path on the public page, also in a subdirectory', () => {
    getConfig().frontendContext = 'public';
    at('/blog/signatures/editor/');
    showInAddressBar(27);
    expect(now()).toBe('/blog/signatures/editor/27/');
    showInAddressBar(28);
    expect(now()).toBe('/blog/signatures/editor/28/');
    showInAddressBar(0);
    expect(now()).toBe('/blog/signatures/editor/');
  });

  it('understands an address without the final slash or with the old ?id=', () => {
    getConfig().frontendContext = 'public';
    at('/signatures/editor?id=9&imgsig_cache_bust=1');
    showInAddressBar(27);
    expect(now()).toBe('/signatures/editor/27/?imgsig_cache_bust=1');
  });
});
