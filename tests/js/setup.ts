import '@testing-library/jest-dom/vitest';

// Inject the editor config that PHP normally provides via wp_json_encode().
// Tests can override individual fields in their own setup if needed.
(globalThis as unknown as { IMGSIG_EDITOR_CONFIG: unknown }).IMGSIG_EDITOR_CONFIG = {
  signatureId: 0,
  userId: 1,
  apiBase: 'http://localhost/wp-json/imagina-signatures/v1',
  restNonce: 'test-nonce',
  locale: 'en_US',
  pluginUrl: 'http://localhost/wp-content/plugins/imagina-signatures',
};

// ProseMirror (≥ 1.42) measures the DOM selection when a command scrolls
// it into view; jsdom has no layout, so ranges report empty rectangles.
if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
}
