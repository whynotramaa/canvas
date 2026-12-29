import type { Icon } from '../icons';
import { comment } from '../app/comments';
import { editor } from '../app/world';
import { byName, COMMANDS, label, SECTIONS } from '../commands';
import { sprout } from '../editor/arrange';
import { get, set, use } from '../state';
import { Card, fire, Item, Rule, Svg } from './parts';

export function MenuCard() {
  const page = use(s => s.mode) === 'page';
  return (
    <Card name="Menu" cls="list at-menu">
      <Item name="New page" />
      <Item name="All pages" text={page ? 'All pages' : 'Back to the page'} />
      <Item name="Search" run={() => set({ panel: 'search' })} />
      <Rule />
      <Item name="Open file" text="Open file…" />
      {page && (
        <>
          <Item name="Save file" />
          <Item name="Export PNG" />
          <Item name="Export SVG" />
        </>
      )}
      <Rule />
      {page && (
        <>
          <Item name="Rename page" run={() => set({ panel: 'rename' })} />
          <Item text="Tags" run={() => set({ panel: 'tags' })} />
          <Item name="Page background" />
        </>
      )}
      <Item name="Tidy" />
      {page && (
        <>
          <Item name="Comment" run={() => comment()} />
          <Item name="Version history" />
        </>
      )}
      <Item name="Light or dark" text={get().dark ? 'Light mode' : 'Dark mode'} />
      <Item name="All shortcuts" run={() => set({ panel: 'keys' })} />
      {page && (
        <>
          <Rule />
          <Item name="Delete this page" danger />
        </>
      )}
    </Card>
  );
}
export function MoreCard() {
  const p = use(s => s.picked);
  if (!p) return null;
  return (
    <Card name="More" cls="list at-dock">
      {(p.kind === 'shape' || p.kind === 'text' || p.arrows) && p.count === 1 && <Item name="Edit text" />}
      {p.kind !== 'image' && p.kind !== 'line' && !p.words && <Item text="Next font" run={byName('Handwritten').run} />}
      <Item name="Duplicate" />
      {(p.count > 1 || p.grouped) && <Item name="Group or ungroup" text={p.grouped ? 'Ungroup' : 'Group'} />}
      <Item name="Bring to front" />
      <Item name="Send to back" />
      <Rule />
      <Item name="Put in a frame" />
      {p.count > 1 && <Item name="Tidy" />}
      <Item name="Comment" run={() => comment()} />
      {p.kind === 'shape' && p.count === 1 && <Item text="Add a joined shape" run={() => sprout(editor, 1, 0)} />}
      <Rule />
      <Item name="Delete" danger />
    </Card>
  );
}
const EXTRA: [string, Icon][] = [
  ['Hand', 'hand'],
  ['Diamond', 'diamond'],
  ['Ellipse', 'ellipse'],
  ['Line', 'line'],
  ['Image', 'image'],
];
export const ToolsCard = () => (
  <Card name="More tools" cls="list at-dock">
    {EXTRA.map(([n, i]) => (
      <button key={n} className="item" onClick={fire(n)}>
        <Svg name={i} />
        <span>{n}</span>
      </button>
    ))}
  </Card>
);
export function Keys() {
  return (
    <Card name="Keyboard shortcuts" cls="keys" modal>
      <header>
        <h1>Keyboard shortcuts</h1>
        <button className="plain" onClick={() => set({ panel: null })}>
          Close
        </button>
      </header>
      <div className="kg">
        {SECTIONS.map(s => (
          <section key={s}>
            <h2>{s}</h2>
            <dl>
              {COMMANDS.filter(c => c.section === s).map(c => (
                <div key={c.name}>
                  <dt>{c.name}</dt>
                  <dd className="kk">
                    {label(c.keys)
                      .split(' ')
                      .map((k, i) => (
                        <kbd key={i}>{k}</kbd>
                      ))}
                    {'also' in c && c.also && (
                      <>
                        <span>or</span>
                        <kbd>{c.also}</kbd>
                      </>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Card>
  );
}
