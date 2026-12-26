import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { clearLoadedAhead } from './lib/loadAhead';
import { checkLocalStreamer } from './lib/server';
import { setupTv } from './lib/tv';

// Loaded-ahead video is temporary: clear anything a closed tab or crash left behind
clearLoadedAhead();
// Streaming from an Ember app on this computer, if one was set up in Settings and is running
void checkLocalStreamer();
setupTv();

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
