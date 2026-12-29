import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deepStrictEqual, ok } from 'node:assert';
import { browser, site } from './browser';

const outdir = mkdtempSync(join(tmpdir(), 'canvas-build-')),
  state = mkdtempSync(join(tmpdir(), 'canvas-worker-')),
  port = Number(process.env.SHARE_PORT ?? 8799);
const built = Bun.spawnSync(['bun', 'build.ts'], {
  env: { ...process.env, OUT: outdir, SHARE_URL: `http://localhost:${port}` },
});
if (built.exitCode) {
  console.error(String(built.stderr));
  process.exit(1);
}
const worker = Bun.spawn(
  [
    'bunx',
    'wrangler',
    'dev',
    '-c',
    'worker/wrangler.toml',
    '--port',
    String(port),
    '--persist-to',
    state,
    '--var',
    'ALLOWED_ORIGIN:http://localhost',
    '--show-interactive-dev-session=false',
  ],
  { stdout: 'ignore', stderr: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } },
);
const server = await site(outdir),
  host = await browser(),
  guest = await browser(),
  url = server.url.href;
const saved = `new Promise((ok, no) => { const q = indexedDB.open('canvas'); q.onerror = no; q.onsuccess = () => { const g = q.result.transaction('elements').objectStore('elements').getAll(); g.onsuccess = () => { q.result.close(); ok(g.result.filter(e => !e.customData?.page && !e.isDeleted)); }; }; })`;
let failed = 0;
const only = process.argv[2] ?? '';
const check = async (name: string, job: () => Promise<string | void>) => {
  if (!new RegExp(only).test(name)) return;
  try {
    console.log(`pass  ${name}${await job().then(s => (s ? `, ${s}` : ''))}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n${(e as Error).message}`);
  }
};
const ready = `!!document.querySelector('.name span')?.textContent`;
const keep = `window.__blobs = []; { const make = URL.createObjectURL; URL.createObjectURL = b => { __blobs.push(b); return make.call(URL, b); }; HTMLAnchorElement.prototype.click = () => {}; }`;
const fresh = async (p: Awaited<ReturnType<typeof host.open>>) => {
  const name = `document.querySelector('.name span').textContent`,
    was = await p.run<string>(name);
  await p.key('KeyN', 'n', 1);
  await p.until(`${name} !== ${JSON.stringify(was)}`);
};
const press = (name: string) =>
  `[...document.querySelectorAll('button')].find(b => b.textContent.startsWith(${JSON.stringify(name)}) || b.ariaLabel === ${JSON.stringify(name)}).click()`;
try {
  await check('A shape is still there after a reload', async () => {
    const p = await host.open(url);
    await p.until(ready);
    await p.key('Digit2', '2');
    await p.drag(200, 200, 360, 280);
    await p.until(`${saved}.then(l => l.length === 1)`);
    await p.send('Page.reload');
    await Bun.sleep(300);
    await p.until(ready);
    const [el] = await p.run(saved);
    deepStrictEqual([el.type, el.width, el.height], ['rectangle', 160, 80]);
    await p.key('KeyA', 'a', 2);
    await p.until(`!!document.querySelector('.props')`);
    deepStrictEqual(p.problems, []);
    p.close();
  });
  await check('An Excalidraw file survives open and save', async () => {
    const p = await host.open(url),
      text = await Bun.file(import.meta.dir + '/sample.excalidraw').text();
    await p.until(ready);
    await p.run(keep);
    await p.run(
      `{ const t = new DataTransfer(); t.items.add(new File([${JSON.stringify(text)}], 'Sample.excalidraw')); dispatchEvent(new DragEvent('drop', { dataTransfer: t, clientX: 400, clientY: 300 })); }`,
    );
    await p.until(`document.querySelector('.name span').textContent === 'Sample'`);
    await p.run(press('Menu'));
    await p.until(`!!document.querySelector('.at-menu')`);
    await p.run(press('Save file'));
    await p.until(`__blobs.some(b => b.type === 'application/json')`);
    deepStrictEqual(
      JSON.parse(await p.run(`__blobs.find(b => b.type === 'application/json').text()`)),
      JSON.parse(text),
    );
    deepStrictEqual(p.problems, []);
    p.close();
  });
  await check('An arrow follows its box through move and undo', async () => {
    const p = await host.open(url);
    await p.until(ready);
    await fresh(p);
    await p.key('Digit2', '2');
    await p.drag(200, 200, 360, 280);
    await p.key('Digit2', '2');
    await p.drag(620, 200, 780, 280);
    await p.key('Digit5', '5');
    await p.drag(280, 240, 700, 240);
    await p.key('Escape', 'Escape');
    const arrow = () =>
      p.run(
        `${saved}.then(l => { const e = l.find(e => e.type === 'arrow' && e.startBinding && e.endBinding && e.id !== 'arrow-1'); return e && [e.x, e.y, ...e.points.at(-1)].map(Math.round); })`,
      );
    const settle = async (test: (v: number[]) => boolean) => {
      for (let i = 0; i < 60; i++) {
        const v = await arrow();
        if (v && test(v)) return v;
        await Bun.sleep(80);
      }
      throw new Error('The arrow is at ' + JSON.stringify(await arrow()));
    };
    const first = await settle(v => v[0] === -352 && v[1] === -210);
    await p.drag(621, 215, 621, 415);
    const moved = await settle(v => v[3]! > 100);
    await p.key('KeyZ', 'z', 2);
    deepStrictEqual(await settle(v => v[3] === first[3]), first);
    ok(moved[3] !== first[3]);
    deepStrictEqual(p.problems, []);
    p.close();
  });
  await check('An edit reaches a second browser', async () => {
    for (let i = 0; i < 100; i++) {
      if (
        await fetch(`http://localhost:${port}/`, { headers: { origin: 'http://localhost' } }).then(
          r => r.status === 404,
          () => false,
        )
      )
        break;
      await Bun.sleep(200);
    }
    const p = await host.open(url);
    await p.until(ready);
    await fresh(p);
    await p.key('Digit2', '2');
    await p.drag(200, 200, 360, 280);
    await p.key('KeyU', 'u', 1);
    await p.until(`!!document.querySelector('.at-share')`);
    await p.run(press('Create link'));
    await p.until(`!!document.querySelector('.at-share input[readonly]')`);
    const link = await p.run(`document.querySelector('.at-share input[readonly]').value`);
    await p.until(`document.querySelector('.strip .share').textContent.startsWith('Shared')`);
    const q = await guest.open(link);
    await q.until(ready);
    await q.until(`${saved}.then(l => l.length === 1)`);
    const t = Date.now();
    await p.key('Escape', 'Escape');
    await p.key('Digit4', '4');
    await p.drag(300, 520, 460, 610);
    await q.until(`${saved}.then(l => l.length === 2 && l.some(e => e.type === 'ellipse'))`);
    const took = Date.now() - t;
    await q.key('Digit3', '3');
    await q.drag(900, 500, 1000, 600);
    await p.until(`${saved}.then(l => l.some(e => e.type === 'diamond' && e.width === 100))`);
    deepStrictEqual([p.problems, q.problems], [[], []]);
    p.close();
    q.close();
    return `saved on the other side after ${took} ms`;
  });
  await check('10,000 shapes pan, zoom and drag', async () => {
    const p = await host.open(url + '?bench');
    await p.until('!!window.result', 60000);
    const r =
      await p.run<Record<string, { median: number; p95: number; worst: number; work95: number }>>('window.result');
    for (const [name, v] of Object.entries(r))
      console.log(
        `      ${name}: frame median ${v.median}, 95th ${v.p95}, worst ${v.worst}, script 95th ${v.work95} ms`,
      );
    const removal = await p.run<number>('window.removal');
    console.log(`      Delete, whole board: ${removal} ms with undo`);
    deepStrictEqual(p.problems, []);
    ok(removal <= 500, `Deleting the whole board took ${removal} ms`);
    const slow = Object.entries(r).filter(([, v]) => v.work95 > 16);
    if (slow.length) throw new Error('Over 16 ms of script: ' + slow.map(s => s[0]).join(', '));
  });
} finally {
  host.stop();
  guest.stop();
  server.stop(true);
  worker.kill();
  await worker.exited;
  rmSync(outdir, { recursive: true, force: true });
  rmSync(state, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
