import { rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const serve = process.argv.includes('--serve');
const share = process.env.SHARE_URL ?? (serve ? 'http://localhost:8787' : '');
if (!serve) process.env.NODE_ENV = 'production';
const outdir = process.env.OUT ?? 'dist';
await rm(outdir, { recursive: true, force: true });
const build = async () => {
  const out = await Bun.build({
    entrypoints: ['src/index.html'],
    outdir,
    splitting: true,
    minify: !serve,
    sourcemap: serve ? 'inline' : 'none',
    publicPath: '/',
    define: {
      SHARE_URL: JSON.stringify(share),
      'process.env.NODE_ENV': JSON.stringify(serve ? 'development' : 'production'),
    },
  });
  if (!out.success) {
    console.error(out.logs.join('\n'));
    if (!serve) process.exit(1);
  }
  return out;
};
const out = await build();
if (serve) {
  const { watch } = await import('node:fs');
  let timer: Timer | undefined;
  watch('src', { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(build, 80);
  });
  const server = Bun.serve({
    port: Number(process.env.PORT ?? 3000),
    async fetch(r) {
      const p = new URL(r.url).pathname,
        f = Bun.file(outdir + (p === '/' ? '/index.html' : p));
      return (await f.exists()) ? new Response(f) : new Response('Not found', { status: 404 });
    },
  });
  console.log(String(server.url));
} else {
  const html = await Bun.file(outdir + '/index.html').text();
  let total = 0;
  for (const f of out.outputs)
    if (/\.(js|css)$/.test(f.path)) {
      const name = f.path.split('/').pop()!,
        size = gzipSync(await f.arrayBuffer()).length,
        first = html.includes(name);
      if (first) total += size;
      console.log(`${(size / 1024).toFixed(1).padStart(7)} KB  ${first ? 'startup' : 'later  '}  ${name}`);
    }
  console.log(`${(total / 1024).toFixed(1).padStart(7)} KB  startup total`);
}
