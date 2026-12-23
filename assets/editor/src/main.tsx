import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initAssetsBaseUrl } from './core/compiler/assets';
import './styles/globals.css';
import './styles/canvas.css';
import './styles/compact.css';

// Hosted icons (social / contact blocks) resolve against the plugin URL.
initAssetsBaseUrl();

const container = document.getElementById('imagina-editor-root');
if (!container) {
  throw new Error('Mount point #imagina-editor-root not found in the iframe document.');
}

// wp-admin calls its whole content area "main"; here that is the canvas,
// and the top bar and the sidebars are landmarks of their own.
document.getElementById('wpbody')?.removeAttribute('role');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
