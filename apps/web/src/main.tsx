import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource/schibsted-grotesk/latin-400.css';
import '@fontsource/schibsted-grotesk/latin-500.css';
import '@fontsource/schibsted-grotesk/latin-600.css';
import '@fontsource/schibsted-grotesk/latin-700.css';
import './styles.css';
import { startNative } from './lib/native';
import { startSync } from './sync/run';

import { DEMO } from './mode';

void startNative();
startSync();
// Ask the browser not to clear the log under storage pressure (granted automatically in the app).
if (!DEMO) void navigator.storage?.persist?.();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
