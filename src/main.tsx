import { createRoot } from 'react-dom/client';
import * as app from './app';
import { listen } from './commands';
import { addFaces } from './faces';
import { Ui } from './ui';

addFaces();
app.mount(document.getElementById('canvas')!);
listen();
createRoot(document.getElementById('ui')!).render(<Ui />);
if (location.search.includes('bench')) void import('./bench').then(b => b.bench());
else void app.start();
