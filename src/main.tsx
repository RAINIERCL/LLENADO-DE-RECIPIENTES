import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker for offline PWA support
try {
  registerSW({ immediate: true });
} catch {
  // Ignore if running in an environment that restricts service workers
}

createRoot(document.getElementById('root')!).render(<App />);
