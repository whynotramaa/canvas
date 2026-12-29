import { useRef, useState } from 'react';
import { cardSpot, pinSpot, reply, resolve, thread } from '../app/comments';
import { chosen } from '../app/overview';
import { rename, tidyTag, toggleTag } from '../app/pages';
import { current, run, tags, when } from '../app/world';
import { get, set, use } from '../state';
import { Card, Svg } from './parts';

const near = (): { cls: string; style?: React.CSSProperties } => {
  const c = get().mode === 'overview' && cardSpot();
  return c
    ? {
        cls: 'small',
        style: {
          left: Math.max(8, Math.min(innerWidth - 280, c.x - 8)),
          top: Math.max(72, Math.min(innerHeight - 320, c.y + 4)),
        },
      }
    : { cls: 'small at-menu' };
};
const targets = () => (get().mode === 'overview' ? chosen() : [current()]);
export function Rename() {
  use(s => s.epoch);
  const page = targets()[0],
    done = useRef(false);
  if (!page) return null;
  const save = (v: string) => {
    if (!done.current) {
      done.current = true;
      run(() => rename(page, v));
      set({ panel: null });
    }
  };
  return (
    <Card name="Rename page" {...near()}>
      <input
        aria-label="Page name"
        defaultValue={page.name}
        maxLength={200}
        onFocus={e => e.target.select()}
        onBlur={e => save(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') save(e.currentTarget.value);
          if (e.key === 'Escape') done.current = true;
        }}
      />
    </Card>
  );
}
export function Tags() {
  use(s => s.epoch);
  const list = targets(),
    [query, setQ] = useState(''),
    tag = tidyTag(query),
    all = tags().filter(x => x.includes(tag));
  if (!list.length) return null;
  const flip = (tag: string) => {
    run(() => toggleTag(list, tag));
    setQ('');
  };
  return (
    <Card name="Tags" {...near()}>
      <input
        aria-label="Tag"
        placeholder="Type a tag"
        value={query}
        maxLength={40}
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && tag) {
            e.preventDefault();
            flip(tag);
          }
        }}
      />
      {all.map(x => {
        const on = list.every(p => p.tags.includes(x));
        return (
          <button key={x} className="item" aria-pressed={on} onClick={() => flip(x)}>
            <span>#{x}</span>
            {on && <Svg name="check" />}
          </button>
        );
      })}
      {tag && !all.includes(tag) && (
        <button className="item" onClick={() => flip(tag)}>
          <span>Add #{tag}</span>
        </button>
      )}
    </Card>
  );
}
export function Thread() {
  use(s => s.epoch);
  const id = use(s => s.thread),
    el = id ? thread(id) : null,
    [x, y] = pinSpot(),
    [draft, setQ] = useState('');
  const send = () => {
    if (draft.trim()) {
      reply(draft);
      setQ('');
    }
  };
  return (
    <Card
      name="Comment"
      cls="form thread"
      style={{
        left: Math.max(8, Math.min(innerWidth - 308, x + 22)),
        top: Math.max(72, Math.min(innerHeight - 300, y)),
      }}
    >
      {el?.notes?.length ? (
        <ol>
          {el.notes.map((n, i) => (
            <li key={i}>
              <b>{n.by}</b> <time>{when(n.at)}</time>
              <p>{n.text}</p>
            </li>
          ))}
        </ol>
      ) : null}
      <input
        aria-label={el ? 'Reply' : 'Comment'}
        placeholder={el ? 'Reply' : 'Write a comment'}
        value={draft}
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className="acts">
        {el && (
          <button className="plain" onClick={resolve}>
            Resolve
          </button>
        )}
        <button className="share" disabled={!draft.trim()} onClick={send}>
          {el ? 'Reply' : 'Comment'}
        </button>
      </div>
    </Card>
  );
}
