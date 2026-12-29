import { restore } from '../app/history';
import { back } from '../app/navigate';
import { showTag } from '../app/overview';
import { run } from '../app/world';
import { toggle } from '../commands';
import { use } from '../state';
import { Undo } from './bars';
import { Act, fire, Sep, Svg } from './parts';
import { hint } from './tips';

function Title() {
  const mode = use(s => s.mode),
    name = use(s => s.name),
    panel = use(s => s.panel),
    tag = use(s => s.tag);
  const page = mode === 'page';
  return (
    <div className="card tray">
      {mode === 'history' || mode === 'preview' ? (
        <button className="b" aria-label="Back" {...hint('Back', 'Esc')} onClick={() => run(back)}>
          <Svg name="back" />
        </button>
      ) : (
        <Act name="Menu" icon="menu" open={panel === 'menu'} />
      )}
      <Sep />
      {page ? (
        <button className="name" {...hint('All pages', '`')} onClick={fire('All pages')}>
          <Svg name="pages" />
          <span>{name}</span>
        </button>
      ) : (
        <h1 className="name">
          <span>{mode === 'history' ? `Versions of ${name}` : name}</span>
        </h1>
      )}
      {tag && (
        <button className="b text tagged" {...hint('Show all pages')} onClick={() => showTag(null)}>
          #{tag}
        </button>
      )}
    </div>
  );
}
function ShareButton() {
  const panel = use(s => s.panel),
    shared = use(s => s.shared),
    people = use(s => s.people);
  const state = shared === 'on' ? (people > 1 ? `Shared, ${people} here` : 'Shared') : null;
  return (
    <button
      className="share"
      aria-expanded={panel === 'share'}
      {...hint('Share', 'Alt U')}
      onClick={() => toggle('share')}
    >
      {state ?? (shared === 'lost' ? 'Reconnecting' : 'Share')}
    </button>
  );
}
export function Head() {
  const mode = use(s => s.mode),
    dark = use(s => s.dark);
  const page = mode === 'page';
  return (
    <header className="strip">
      <Title />
      <div className="grow" />
      {(page || mode === 'overview') && <Undo cls="phone pair" />}
      {mode === 'overview' && (
        <button className="card b text wide" {...hint('Tidy', 'Alt Z')} onClick={fire('Tidy')}>
          Tidy
        </button>
      )}
      <Act name="Light or dark" icon={dark ? 'sun' : 'moon'} cls="card wide" />
      {(page || mode === 'overview') && <Act name="Search" icon="search" cls={'card' + (page ? ' wide' : '')} />}
      {page && <ShareButton />}
      {mode === 'overview' && (
        <button className="share" onClick={fire('New page')}>
          New page
        </button>
      )}
      {mode === 'preview' && (
        <button className="share" onClick={() => run(restore)}>
          Restore
        </button>
      )}
    </header>
  );
}
