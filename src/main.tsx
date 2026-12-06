import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { isDesktop } from './platform';
import { startIndexedDbIfWeb } from './storage/store';
import { registerOffline } from './web/register';
import './ui/styles.css';

registerOffline();
// the web version keeps its records in IndexedDB; they are read before the app starts
void startIndexedDbIfWeb(isDesktop()).then(() => createRoot(document.getElementById('root')!).render(<App />));
