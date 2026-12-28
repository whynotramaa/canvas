# Canvas rebuild plan

This plan turns `brief.md` into build steps. Stage 1 is detailed. Later stages get their detail when they start, because the stage 1 measurements may change them.

Offline loading is out for now. Boards still save to the browser, but opening the app needs a connection.

## The page view

The brief asks for folders, pages, search and version history. It does not say how you see them.

### Options

| Option | Good | Bad |
|---|---|---|
| Sidebar tree | Familiar, shows structure | Takes canvas width. Shows names, and drawings are easier to recognise by sight. The first version did this and grew five tabs, checkboxes and an action bar. |
| Command menu only | Fast, takes no space | You must remember a name. It cannot show how pages are grouped, and it is weak on a phone. |
| Overview canvas | Shows every drawing. Needs almost no new UI. | Finding one page among hundreds is slow without search. |

### Choice: an overview canvas, with the command menu for search

Press `` ` `` or select the page name at the bottom. The current page shrinks into a card, and you see all your pages on one canvas.

```
┌ Payments ──────────────────┐   ┌ Infra ──────────┐
│ ┌────────┐ ┌────────┐      │   │ ┌────────┐      │
│ │ ▭→▭→▭  │ │  ◇     │      │   │ │ ▭  ▭   │      │
│ └────────┘ └────────┘      │   │ └────────┘      │
│ Checkout   Refunds         │   │ Network         │
└────────────────────────────┘   └─────────────────┘
      ┌────────┐
      │  ○ ▭   │
      └────────┘
      Scratch
```

The overview is an ordinary Excalidraw scene. A page is an image element that shows its thumbnail. A folder is a frame. The tools you already use on shapes therefore work on pages:

| Action | In the overview |
|---|---|
| Open a page | Double-click it, or select it and press `Enter` |
| Move between pages | Arrow keys |
| Put a page in a folder | Drag it into the frame |
| Make a folder | Draw a frame with `F` |
| Rename a page or folder | Double-click its name, or press `F2` |
| Delete or restore a page | `Delete`, then `Ctrl+Z` |
| Clean up the arrangement | Tidy |
| Go back | `Escape` |

You choose where pages sit, and they stay there. A new page goes in the next free space in the current folder.

The command menu, `Ctrl+/`, is the only search box. It finds page names, text inside pages, and commands. Results show the thumbnail and folder. Choosing a text match opens the page at that text.

Version history uses the same view. **Version history** in the command menu lays out one page's saved versions as a row of cards, newest first. Opening a card previews it. Restoring it saves the current state as a version first.

On a phone, the page name opens the overview, one tap opens a page, and a long press starts a drag.

### Limits we accept

- Folders are one level deep, because Excalidraw frames do not nest.
- There are no tags, stars or trash tab. Deleted pages stay recoverable for 30 days through the command menu.
- Zooming out never opens the overview. People zoom out to see large boards, and it would open by accident.

## Decisions

1. **A page is a board.** The brief has folders that hold boards that hold pages. This plan has folders that hold pages. One page is one `.excalidraw` file, one share link and one history. The page controls at the bottom step through the current folder.
2. **Each fact has one owner.** The overview scene owns a page's position and folder. The page record owns its name and elements.
3. **Saving merges by element version.** Two tabs can hold the same page. A save reads the stored page, keeps the newest version of each element, and writes the result in one transaction. Sharing uses the same merge function.
4. **Excalidraw's shortcuts win.** `Ctrl+K` stays as "add link", so the command menu uses `Ctrl+/`. Check the overview and page keys against Excalidraw's current list before binding them.

### Storage

| IndexedDB store | Holds |
|---|---|
| `pages` | Id, name, elements, background, last edit time |
| `overview` | One scene with the page cards and folder frames |
| `files` | Image data, by Excalidraw file id |
| `thumbnails` | One small image per page, redrawn when you leave the page |
| `versions` | Older copies of a page, added in stage 4 |

Stage 1 creates `pages` and `files` and uses a single page. Later stages add the other stores without moving saved data.

## Stage 1: fast canvas

Build in this order. Do not start step 4 until step 3 meets its target.

1. **Project.** Bun, TypeScript, React and one HTML page. Add `bun run dev`, `bun run build` and `bun run typecheck`. Load the production build in a browser, because the first version crashed only there.
2. **Scene, view and renderer.** Element types that match Excalidraw, a grid index, the cached bitmap and one frame loop. Draw rectangles, diamonds, ellipses, lines, arrows, pen strokes, text and images.
3. **Benchmark.** Opening `?bench` loads 10,000 mixed shapes, runs a fixed pan, zoom and drag, and prints the median, 95th percentile and worst frame. Run it on the production build in your normal browser, because an automation browser does not show real speed.
4. **Editing.** Select, box select, move, resize, rotate, delete, duplicate, undo and inline text.
5. **Saving.** Save 300ms after the last change and when the tab is hidden. Tell the user when a save fails.
6. **Interface.** Toolbar, menu, zoom controls and properties panel, in light, dark and phone layouts.

### The performance risk

Moving the cached bitmap is cheap. Redrawing it when a pan passes the 256px margin may not be. Try these in order and stop when the benchmark passes:

1. Cache each shape's `Path2D`, and draw plain boxes for shapes under 8px.
2. When the bitmap moves, redraw only the strips that came into view.
3. Split a full redraw over several frames and show the old bitmap until it finishes.

### Done when

- The 95th percentile frame is 16ms or less for pan, zoom and drag with 10,000 shapes.
- A shape you draw is still there after a reload of the production build.
- Startup JavaScript and CSS are under 150 KB compressed.
- Startup loads four dependencies: `react`, `react-dom`, `roughjs` and `perfect-freehand`.

## Later stages

| Stage | Adds | Done when |
|---|---|---|
| 2. Files | Open, save, drop and paste `.excalidraw`. Frames. PNG and SVG export. | A real file survives open and save with no lost fields, including fields Canvas does not use. |
| 3. Diagrams | Attached arrows, routing, Tidy, Mermaid paste | Two joined boxes keep their arrow through move and undo. |
| 4. Pages | Overview, command menu, page controls, version history | You can make, group, find, delete and restore pages by keyboard and on a phone. |
| 5. Sharing | Private links, live cursors, comments | An edit reaches a second browser, and the server stores only encrypted data. |

The overview waits for stage 4 because it needs frames from stage 2 and Tidy from stage 3. By then it needs little new code beyond thumbnails and page opening.
