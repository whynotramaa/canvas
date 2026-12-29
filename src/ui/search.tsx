import type { Page } from '../store';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as Key,
  type ReactNode,
  type Ref,
} from 'react';
import { newPage, openPage, revive } from '../app/pages';
import { thumbUrl } from '../app/thumbs';
import { pages, run, when } from '../app/world';
import { COMMANDS, runs } from '../commands';
import { set, use } from '../state';
import { Card, Svg } from './parts';

const Bold = ({ text, q }: { text: string; q: string }) => {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  return i < 0 || !q ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
};
function Mini({ page }: { page: Page }) {
  const [url, setUrl] = useState(''),
    dark = use(s => s.dark);
  useEffect(() => {
    let u = '',
      live = true;
    void thumbUrl(page)
      .then(x => {
        u = x;
        if (live) setUrl(x);
        else URL.revokeObjectURL(x);
      })
      .catch(() => {});
    return () => {
      live = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [page.id, dark]);
  return <span className="mini">{url && <img src={url} alt="" />}</span>;
}
interface Hit {
  id: string;
  body: ReactNode;
  run: () => unknown;
  cmd?: boolean;
}
const PAGE_HITS = 8,
  WITH_COMMANDS = 14,
  WITH_DELETED = 16;
function pageHit(p: Page, sub: ReactNode, find?: string): Hit {
  return {
    id: p.id,
    run: () => openPage(p.id, find),
    body: (
      <>
        <Mini page={p} />
        <div>
          <b>{p.name}</b>
          <p>{sub}</p>
        </div>
      </>
    ),
  };
}
function textHit(p: Page, words: string, i: number, t: string) {
  const from = words.lastIndexOf('\n', i) + 1,
    end = words.indexOf('\n', i),
    start = Math.max(from, i - 30);
  return pageHit(
    p,
    <>
      “<Bold text={words.slice(start, Math.min(end < 0 ? Infinity : end, i + 80))} q={t} />”
    </>,
    t,
  );
}
function findPages(sorted: Page[], term: string) {
  const hits: Hit[] = [],
    hash = term.startsWith('#') ? term.slice(1) : null,
    seen = new Set<string>(),
    alive = sorted.filter(p => !p.deleted),
    labels = (p: Page) => p.tags.map(x => '#' + x).join(' ');
  for (const p of alive)
    if (
      hits.length < PAGE_HITS &&
      (hash !== null
        ? p.tags.some(x => x.startsWith(hash))
        : p.name.toLowerCase().includes(term) || p.tags.some(x => x.includes(term)))
    ) {
      seen.add(p.id);
      hits.push(pageHit(p, labels(p)));
    }
  if (term && hash === null)
    for (const p of alive) {
      if (hits.length >= PAGE_HITS) break;
      const words = p.words,
        i = seen.has(p.id) || !words ? -1 : words.toLowerCase().indexOf(term);
      if (words && i >= 0) hits.push(textHit(p, words, i, term));
    }
  return hits;
}
function addCommands(hits: Hit[], t: string) {
  for (const c of COMMANDS)
    if (
      hits.length < WITH_COMMANDS &&
      runs(c) &&
      !c.hide &&
      c.name !== 'Search' &&
      (c.find ?? c.name).toLowerCase().includes(t) &&
      (!c.when || c.when())
    )
      hits.push({
        id: 'c-' + (c.find ?? c.name),
        cmd: true,
        run: () => c.run(),
        body: <div>{c.find && c.section ? c.find : c.name}</div>,
      });
}
function addDeleted(hits: Hit[], sorted: Page[], t: string) {
  for (const p of sorted)
    if (p.deleted && hits.length < WITH_DELETED && (p.name.toLowerCase().includes(t) || 'restore deleted'.includes(t)))
      hits.push({
        id: 'r-' + p.id,
        cmd: true,
        run: () => revive(p),
        body: (
          <div>
            Restore “{p.name}”, deleted {when(p.deleted)}
          </div>
        ),
      });
}
const newHit = (name: string): Hit => ({
  id: 'new',
  cmd: true,
  run: () => newPage(name),
  body: (
    <>
      <span className="ic">
        <Svg name="newpage" />
      </span>
      <div>New page named “{name}”</div>
    </>
  ),
});
function search(q: string) {
  const t = q.trim().toLowerCase(),
    sorted = [...pages.values()].sort((a, b) => b.edited - a.edited),
    hits = findPages(sorted, t);
  if (t && !t.startsWith('#')) {
    addCommands(hits, t);
    addDeleted(hits, sorted, t);
    hits.push(newHit(q.trim()));
  }
  return hits;
}

function Results(props: {
  hits: Hit[];
  i: number;
  list: Ref<HTMLUListElement>;
  over: (n: number) => void;
  go: (h: Hit) => void;
}) {
  return (
    <ul id="hits" role="listbox" ref={props.list}>
      {props.hits.map((h, n) => (
        <li
          key={h.id}
          id={'hit-' + n}
          role="option"
          aria-selected={n === props.i}
          className={(h.cmd ? 'cmd' : '') + (n === props.i ? ' at' : '')}
          onPointerMove={() => n !== props.i && props.over(n)}
          onClick={() => props.go(h)}
        >
          {h.body}
        </li>
      ))}
    </ul>
  );
}

export function Search() {
  const [query, setQ] = useState(''),
    [at, setAt] = useState(0),
    list = useRef<HTMLUListElement>(null),
    hits = search(query);
  const i = Math.min(at, hits.length - 1),
    go = (h?: Hit) => {
      if (!h) return;
      set({ panel: null });
      run(h.run);
    };
  useLayoutEffect(() => {
    list.current?.children[i]?.scrollIntoView({ block: 'nearest' });
  }, [i]);
  const steer = (e: Key) => {
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!d && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (d) setAt((i + d + hits.length) % (hits.length || 1));
    else go(hits[i]);
  };
  return (
    <Card name="Search and commands" cls="menu" modal>
      <div className="q">
        <Svg name="search" />
        <input
          value={query}
          placeholder="Search pages, text and commands"
          aria-label="Search"
          role="combobox"
          aria-expanded="true"
          aria-controls="hits"
          aria-activedescendant={hits[i] ? 'hit-' + i : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={e => {
            setQ(e.target.value);
            setAt(0);
          }}
          onKeyDown={steer}
        />
      </div>
      <Results hits={hits} i={i} list={list} over={setAt} go={go} />
      {!hits.length && (
        <p className="none">{query.trim().startsWith('#') ? 'No page has this tag.' : 'Nothing found.'}</p>
      )}
    </Card>
  );
}
