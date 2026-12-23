import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/globals.css';

const container = document.getElementById('imagina-admin-root');
if (!container) {
  throw new Error('Mount point #imagina-admin-root is missing.');
}

// wp-admin puts every page inside its own `role="main"`. The app brings
// its `<main>`, menu and header, so that one would only announce a second
// "main" with all of ours nested inside it.
container.parentElement?.closest('[role="main"]')?.removeAttribute('role');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
