import { createRoot } from 'react-dom/client';
import '@livebench/ui/styles.css';
import '@livebench/workspace/styles.css';
import 'dockview-react/dist/styles/dockview.css';
import './shell/shell.css';
import { App } from './app.ts';
import { modules } from './modules.ts';
import { Shell } from './shell/shell.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');

const app = new App(window.desktop, modules);
app.start();
createRoot(root).render(<Shell app={app} />);
