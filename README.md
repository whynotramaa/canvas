# Canvas

Canvas is an infinite whiteboard you drive from the keyboard. It runs in a browser tab, saves to that browser, and reads and writes `.excalidraw` files.

`brief.md` describes the product, `PLAN.md` the decisions and `DESIGN.md` the interface.

## Commands

| Command | What it does |
|---|---|
| `bun install` | Installs the packages |
| `bun run dev` | Serves the app at `http://localhost:3000` and rebuilds when a file changes |
| `bun run build` | Writes the site to `dist/` and prints the size of each file |
| `bun run typecheck` | Checks the types of the app and the Worker |
| `bun run test` | Runs the unit tests for merging, arrow routing and encryption |
| `bun run check` | Runs the five end-to-end checks on a production build. It needs `blood-browser`. |

Add `?bench` to the address to measure frame times with 10,000 shapes.

## Sharing

Live links need the Cloudflare Worker in `worker/`.

1. Set `ALLOWED_ORIGIN` in `worker/wrangler.toml` to the address of the site.
2. Run `bunx wrangler login`, then `bun run share:deploy`.
3. Set `SHARE_URL` to the address of the Worker in the Vercel project settings, and deploy the site again.

Without `SHARE_URL`, the **Share** card offers to save a file.
