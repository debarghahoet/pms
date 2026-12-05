import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@pms/ui/fonts.css';
import '@pms/ui/tokens.css';
import './base.css';
import { App } from './App';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
