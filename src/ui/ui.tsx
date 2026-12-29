import { set, use } from '../state';
import { Selection, Toolbar, Undo, Zoom } from './bars';
import { Head } from './head';
import { MenuCard, Keys, MoreCard, ToolsCard } from './menus';
import { Rename, Tags, Thread } from './page-cards';
import { fire } from './parts';
import { Search } from './search';
import { Share } from './share';
import { FontCard, PaperCard, StyleCard } from './style-cards';
import { Tips } from './tips';

function Blank({ page }: { page: boolean }) {
  return (
    <p className="blank">
      {page ? (
        <>
          <span className="wide">Press R and drag to draw a box, or press ? for every shortcut.</span>
          <span className="phone">Pick a tool below and drag to draw.</span>
        </>
      ) : (
        'No pages. Make one to start drawing.'
      )}
    </p>
  );
}
function Dock() {
  const panel = use(s => s.panel),
    away = use(s => s.away),
    picked = use(s => !!s.picked);
  return (
    <div className="dock">
      {away && !panel && (
        <button className="card b text" onClick={fire('Back to content')}>
          Back to content
        </button>
      )}
      {picked && panel === 'style' && <StyleCard />}
      {picked && panel === 'font' && <FontCard />}
      {picked && panel === 'more' && <MoreCard />}
      {panel === 'tools' && <ToolsCard />}
      <Selection />
      <Toolbar />
    </div>
  );
}
function Panels({ page }: { page: boolean }) {
  const panel = use(s => s.panel),
    thread = use(s => s.thread);
  return (
    <>
      {panel === 'menu' && <MenuCard />}
      {panel === 'paper' && page && <PaperCard />}
      {panel === 'share' && <Share />}
      {panel === 'rename' && <Rename />}
      {panel === 'tags' && <Tags />}
      {panel === 'comment' && page && <Thread key={thread ?? 'new'} />}
      {(panel === 'search' || panel === 'keys') && <div className="veil" onPointerDown={() => set({ panel: null })} />}
      {panel === 'search' && <Search />}
      {panel === 'keys' && <Keys />}
    </>
  );
}
function Notice() {
  const note = use(s => s.note);
  return (
    <div className={'note' + (note?.bad ? ' bad' : '')} role={note?.bad ? 'alert' : 'status'}>
      {note && (
        <div className="card">
          {note.text}
          {note.bad && (
            <button className="plain" onClick={() => set({ note: null })}>
              Close
            </button>
          )}
        </div>
      )}
    </div>
  );
}
export function Ui() {
  const mode = use(s => s.mode),
    empty = use(s => s.empty),
    page = mode === 'page';
  use(s => s.dark);
  return (
    <div
      className="ui"
      onPointerDown={e => {
        const t = e.target as HTMLElement;
        if (t.closest('button') || t.closest('.tray')) {
          if (!(document.activeElement as HTMLElement | null)?.closest('[data-panel]')) e.preventDefault();
        }
      }}
    >
      <Head />
      {empty && (page || mode === 'overview') && <Blank page={page} />}
      {page && <Undo cls="card tray corner left wide" />}
      {page && <Dock />}
      <Zoom />
      <Panels page={page} />
      <Notice />
      <Tips />
    </div>
  );
}
