import { createRoot } from 'react-dom/client';
import { mount, start } from './app/start';
import { listen } from './keys';
import { addFaces } from './faces';
import { Ui } from './ui/ui';

addFaces();
mount(document.getElementById('canvas')!);
listen();
createRoot(document.getElementById('ui')!).render(<Ui />);
if (location.search.includes('bench')) void import('./bench').then(b => b.bench());
else void start();
