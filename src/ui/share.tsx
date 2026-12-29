import { useEffect, useRef, useState, type Ref } from 'react';
import { myName, setName, share, shareLink, unshare } from '../app/share';
import { current, run } from '../app/world';
import { get, set, use } from '../state';
import { Card, fire } from './parts';

function useJob() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const attempt = (f: () => Promise<void>) => {
    setError('');
    return f().catch(e => {
      if (get().panel !== 'share') throw e;
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    });
  };
  const job = (f: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    run(() => attempt(f).finally(() => setBusy(false)));
  };
  return { busy, error, attempt, job };
}
function Offline() {
  return (
    <Card name="Share this page" cls="form at-share">
      <h2>Share this page</h2>
      <p>Live links are not set up on this site yet. Save the page as a file and send that instead.</p>
      <div className="acts">
        <button
          className="share"
          onClick={() => {
            set({ panel: null });
            fire('Save file')();
          }}
        >
          Save file
        </button>
      </div>
    </Card>
  );
}

function NameField({ done }: { done: () => void }) {
  return (
    <label>
      Your name
      <input
        defaultValue={myName()}
        maxLength={40}
        placeholder="Guest"
        onBlur={e => setName(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            setName(e.currentTarget.value);
            done();
          }
        }}
      />
    </label>
  );
}

function LinkView(props: {
  link: string;
  busy: boolean;
  copied: boolean;
  main: Ref<HTMLButtonElement>;
  copy: () => void;
  stop: () => void;
}) {
  const owner = current()?.room?.owner,
    lost = use(s => s.shared === 'lost');
  return (
    <>
      <label>
        Link
        <input readOnly value={props.link} onFocus={e => e.target.select()} />
      </label>
      <div className="acts">
        <button className="plain" aria-disabled={props.busy} onClick={props.stop}>
          {owner ? 'Stop sharing' : 'Leave'}
        </button>
        <button ref={props.main} className="share" aria-live="polite" onClick={props.copy}>
          {props.copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      {lost && <p role="status">Trying to reach the sharing server. Your changes are saved here and will be sent.</p>}
    </>
  );
}

function ShareForm() {
  const { busy, error, attempt, job } = useJob(),
    [copied, setCopied] = useState(false),
    link = shareLink(),
    main = useRef<HTMLButtonElement>(null),
    linked = useRef(!!link);
  useEffect(() => {
    if (linked.current !== !!link && document.activeElement === document.body) main.current?.focus();
    linked.current = !!link;
  }, [link]);
  const copy = () =>
    run(() =>
      attempt(async () => {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }),
    );
  return (
    <Card name="Share this page" cls="form at-share">
      <h2>Share this page</h2>
      <p>Anyone with the link can view and edit. The drawing is encrypted, and only the link can open it.</p>
      <NameField done={() => (link ? copy() : job(share))} />
      {link ? (
        <LinkView link={link} busy={busy} copied={copied} main={main} copy={copy} stop={() => job(unshare)} />
      ) : (
        <div className="acts">
          <button ref={main} className="share" aria-disabled={busy} onClick={() => job(share)}>
            {busy ? 'Creating link' : 'Create link'}
          </button>
        </div>
      )}
      {error && (
        <p className="fail" role="alert">
          {error}
        </p>
      )}
    </Card>
  );
}
export function Share() {
  use(s => s.epoch);
  return SHARE_URL ? <ShareForm /> : <Offline />;
}
