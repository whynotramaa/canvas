# Canvas brief

Canvas is an infinite whiteboard you drive from the keyboard. It opens in a browser tab and needs no account. It should feel like a faster, tidier Excalidraw on a cheap laptop.

This is a fresh start. The first version had too many features and slowed down on big boards.

## Who it is for

People who sketch system diagrams and flowcharts, know Excalidraw's shortcuts, and want to keep their existing `.excalidraw` files.

## What it does

1. Draws rectangles, diamonds, ellipses, arrows, lines, pen strokes, text and images in a hand-drawn style.
2. Opens and saves `.excalidraw` files. Uses Excalidraw's shortcuts.
3. Pans and zooms smoothly with 10,000 shapes on a board.
4. Routes arrows around boxes and keeps them attached when boxes move.
5. Tidies a messy layout with one click.
6. Turns pasted Mermaid flowcharts into shapes you can edit.
7. Keeps many pages, with tags, search and version history.
8. Shares a board by private link, with live cursors and comments. Guests need no account.

## What it leaves out

- AI text to diagram
- Accounts, teams and cloud sync
- Opening the app without a connection, for now
- Folders
- Icon library, component library, templates and slides
- Tables, maths, code blocks and web embeds
- PDF, draw.io and SVG import
- Custom keymaps, backdrops and named styles

Add one of these only when a real user asks for it.

## Architecture

The rule is to do the least work per frame and keep one owner for each piece of state.

| Part | Owns | Knows nothing about |
|---|---|---|
| `scene` | The elements, selection and undo | The screen, React |
| `view` | Pan and zoom | Elements |
| `render` | The canvas and its cached bitmap | React, storage |
| `ui` | Toolbar, menu and panels | Drawing code |
| `store` | IndexedDB reads and writes | Everything above |
| `sync` | The connection to the sharing server | Drawing code, UI |

- **One format.** Excalidraw's element format is also the in-memory format and the saved format. There is no conversion step to keep correct. Mermaid and Tidy output the same elements.
- **Canvas outside React.** Panning, zooming and dragging never re-render React. React draws only the toolbar and panels.
- **One frame loop.** Each change marks the canvas dirty. One `requestAnimationFrame` callback draws it once.
- **Simple sync.** Each element carries a version number and the newest version wins, as in Excalidraw. This needs no CRDT library. The sharing server relays encrypted changes and stores the latest encrypted board.
- **Late loading.** Tidy, Mermaid, sharing and export load on first use.

### Drawing big boards

1. Find the visible shapes with a grid index.
2. Draw them to a bitmap 256px larger than the screen on each side.
3. While panning, move the bitmap. Redraw only when the view leaves its margin.
4. While zooming, scale the bitmap. Redraw it sharply 120ms after the last zoom step.
5. While dragging, draw only the moving shapes and their arrows above the bitmap.
6. When a shape is under about 8px on screen, draw a plain box. Skip text too small to read.

## Stack

TypeScript, Bun, React for the panels, Canvas 2D, `perfect-freehand`, `fractional-indexing` and plain CSS. Tidy and Mermaid load `@dagrejs/dagre` on first use. Pencil lines and hatching are drawn by `src/ink.ts`, so `roughjs` is not needed. The site is static on Vercel. Sharing runs on one Cloudflare Worker.

Any other dependency needs a reason written in the commit that adds it.

## UI

`DESIGN.md` holds the full design.

- The drawing fills the window. The toolbar sits at the bottom centre, and controls for the selected shape appear above it. There is no sidebar.
- Every action has a shortcut of one or two keys that leaves browser shortcuts alone.
- Black and white with very thin flat borders. No shadows or gradients. Orange-red marks the selection. No blue in the interface.
- Haffer for the interface. Rounded duotone icons with a warm second colour. One icon has one meaning.
- Lines look like pencil by default. Text has a choice of handwritten, sans, serif and mono fonts.
- No sparkles icon and no decoration.
- The layout works on a phone and in dark mode from the first screen.

## Targets

| Measure | Target |
|---|---|
| Pan and zoom with 10,000 shapes | 16ms per frame |
| Drag one shape on that board | 16ms per frame |
| First load, compressed JavaScript and CSS | Under 150 KB |
| Dependencies loaded at startup | 4 or fewer |

## Build order

Each stage ends with something usable.

1. **Fast canvas.** Shapes, select, move, resize, pan, zoom, undo and local saving. Meet the frame targets before stage 2.
2. **Files.** Open, save, drop and paste `.excalidraw`. Export PNG and SVG.
3. **Diagrams.** Attached arrows, routing, Tidy and Mermaid paste.
4. **Pages.** Overview, tags, search and version history.
5. **Sharing.** Private links, live cursors and comments.

## Checks

Keep five end-to-end checks and run them against the production build:

1. Draw a shape, reload, and find it still there.
2. Open a real `.excalidraw` file, save it, and compare the two.
3. Connect two boxes, move one, undo, and see the arrow follow.
4. Pan and zoom 10,000 shapes and meet the frame target.
5. Open a share link in a second browser and see an edit arrive.

Write a unit test only for file handling, arrow routing and sync merging.

## Lessons from the first version

- The cached bitmap was thrown away on every pan and zoom step, so every visible shape was redrawn each time.
- All app logic sat in one React component, so moving the view re-rendered the whole app.
- The local production build crashed on load because it called React's development JSX function. `bun run smoke` checked only routes and file sizes, so it could not catch this.
- Two formats, ours and Excalidraw's, meant a converter and special recovery data in every saved file.
