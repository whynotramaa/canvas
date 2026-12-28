import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function site(dir = 'dist') {
  return Bun.serve({
    port: 0,
    async fetch(r) {
      const p = new URL(r.url).pathname,
        f = Bun.file(dir + (p === '/' ? '/index.html' : p));
      return (await f.exists()) ? new Response(f) : new Response(null, { status: 404 });
    },
  });
}
export async function browser(size = '1440x900') {
  const profile = mkdtempSync(join(tmpdir(), 'canvas-check-')),
    child = Bun.spawn(['blood-browser', 'serve', '--cdp', '--port=0', '--user-data-dir=' + profile], {
      stdout: 'ignore',
      stderr: 'ignore',
    }),
    file = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(file); i++) await Bun.sleep(100);
  const base = `http://127.0.0.1:${readFileSync(file, 'utf8').split('\n')[0]}`;
  const open = async (url: string) => {
    const tab = (await (await fetch(`${base}/json/new?${url}`, { method: 'PUT' })).json()) as {
        webSocketDebuggerUrl: string;
      },
      ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise(r => {
      ws.onopen = r;
    });
    let id = 0;
    const waiting = new Map<number, (m: any) => void>(),
      problems: string[] = [];
    ws.onmessage = e => {
      const m = JSON.parse(String(e.data));
      if (m.method === 'Runtime.exceptionThrown')
        problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        problems.push(m.params.args.map((a: any) => a.value ?? a.description).join(' '));
      waiting.get(m.id)?.(m);
    };
    const send = (method: string, params: object = {}) =>
      new Promise<any>((ok, no) => {
        waiting.set(++id, m => (m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result)));
        ws.send(JSON.stringify({ id, method, params }));
      });
    await send('Runtime.enable');
    await send('Page.enable');
    const [width, height] = size.split('x').map(Number);
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url });
    const run = async <T = any>(expression: string): Promise<T> => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const until = async (expression: string, ms = 8000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(expression).catch(() => false)) return;
        await Bun.sleep(60);
      }
      throw new Error('Timed out: ' + expression + (problems.length ? '\n' + problems.join('\n') : ''));
    };
    const mouse = (type: string, x: number, y: number, extra: object = {}) =>
      send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
        ...extra,
      });
    const drag = async (x1: number, y1: number, x2: number, y2: number, steps = 8) => {
      await mouse('mousePressed', x1, y1);
      for (let i = 1; i <= steps; i++)
        await mouse('mouseMoved', x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps);
      await mouse('mouseReleased', x2, y2);
    };
    const click = async (x: number, y: number) => {
      await mouse('mousePressed', x, y);
      await mouse('mouseReleased', x, y);
    };
    const key = async (code: string, k: string, modifiers = 0) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, modifiers });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, modifiers });
    };
    const type = (text: string) => send('Input.insertText', { text });
    const shot = async (path: string) => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      await Bun.write(path, Buffer.from(r.data, 'base64'));
    };
    return {
      send,
      run,
      until,
      mouse,
      drag,
      click,
      key,
      type,
      shot,
      problems,
      size: (width: number, height: number, mobile = false) =>
        send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }),
      dark: (on: boolean) =>
        send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-color-scheme', value: on ? 'dark' : 'light' }],
        }),
      close: () => ws.close(),
    };
  };
  return {
    open,
    stop() {
      child.kill();
      rmSync(profile, { recursive: true, force: true });
    },
  };
}
