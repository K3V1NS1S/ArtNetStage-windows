import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/theme.css';
import './styles/shell.css';
import './styles/launcher.css';
import './styles/luci.css';
import './styles/qlab.css';

// Senza StrictMode: la sessione audio apre risorse del browser (AudioContext) che non vanno create due volte.
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
