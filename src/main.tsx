import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { useGame, makeProbe } from './state/store';

// Development-only hook for automated UI testing (stripped from production builds).
if (import.meta.env.DEV) Object.assign(window, { __cb: useGame, __probe: makeProbe });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
