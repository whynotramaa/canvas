import { paper, theme } from '../look';
import { get, set } from '../state';
import { editor, ground, images, pages, renderer, world, pageId } from './world';
import { loadThumbs, thumbStamps } from './thumbs';
import { drawSnaps } from './history';

const media = matchMedia('(prefers-color-scheme: dark)');
export function flipTheme() {
  const dark = !theme.dark;
  try {
    if (dark === media.matches) localStorage.removeItem('canvas-theme');
    else localStorage.setItem('canvas-theme', dark ? 'dark' : 'light');
  } catch {}
  retheme(dark);
}
const showTheme = () => {
  document.documentElement.dataset.theme = theme.dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', paper());
  set({ dark: theme.dark, epoch: get().epoch + 1 });
};
function retheme(dark: boolean) {
  theme.dark = dark;
  showTheme();
  const { mode } = get();
  const page = mode === 'preview' ? world.previewed : pages.get(pageId);
  ground(page?.background ?? '#ffffff');
  thumbStamps.clear();
  for (const id of pages.keys()) images.delete('page:' + id);
  for (const id of ['now', ...world.versions.map(v => v.id)]) images.delete('snap:' + id);
  if (mode === 'history') drawSnaps();
  renderer.redraw();
  editor.text.place();
  if (mode === 'overview') void loadThumbs();
}
export function watchTheme() {
  theme.dark = document.documentElement.dataset.theme === 'dark';
  showTheme();
  const wanted = () => {
    let kept: string | null = null;
    try {
      kept = localStorage.getItem('canvas-theme');
    } catch {}
    return kept ? kept === 'dark' : media.matches;
  };
  const recheck = () => {
    if (wanted() !== theme.dark) retheme(wanted());
  };
  media.addEventListener('change', recheck);
  window.addEventListener('storage', e => {
    if (!e.key || e.key === 'canvas-theme') recheck();
  });
}
