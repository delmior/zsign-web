import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { enableOffline } from './offline.ts';
import './app.css';

const root = document.getElementById('root');
if (!root) throw new Error('No #root element');
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);
// The built page already contains the rendered app, the dev server sends an empty element.
if (root.hasChildNodes()) hydrateRoot(root, app);
else createRoot(root).render(app);
enableOffline();
