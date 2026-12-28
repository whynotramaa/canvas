# Canvas rebuild plan

This plan turns `brief.md` into build steps. Stage 1 is detailed. Later stages get their detail when they start, because the stage 1 measurements may change them.

Offline loading is out for now. Boards still save to the browser, but opening the app needs a connection.

## The page view

The brief asks for pages, tags, search and version history. It does not say how you see them.

### Options

| Option | Good | Bad |
|---|---|---|
| Sidebar tree | Familiar, shows structure | Takes canvas width. Shows names, but drawings are easier to recognise by sight. The first version did this and grew five tabs, checkboxes and an action bar. |
| Command menu only | Fast, takes no space | You must remember a name. It cannot show your pages side by side, and it is weak on a phone. |
| Overview canvas | Shows every drawing. Needs almost no new UI. | Finding one page among hundreds is slow without search. |

### Choice: an overview canvas, with the command menu for search

Press `` ` `` or select the page name at the top. The current page shrinks into a card, and you see all your pages on one canvas.

```
┌────────┐   ┌────────┐   ┌────────┐
│ ▭→▭→▭  │   │  ◇     │   │ ▭  ▭   │
└────────┘   └────────┘   └────────┘
Checkout     Refunds      Network
#payments    #payments    #infra
             #draft
```

The overview is an ordinary Excalidraw scene. A page is an image element that shows its thumbnail. The tools you already use on shapes therefore work on pages:

| Action | In the overview |
|---|---|
| Open a page | Double-click it, or select it and press `Enter` |
| Move between pages | Arrow keys |
| Tag the selected pages | Press `#` and type a tag. Existing tags are suggested. |
| Remove a tag | Press `#` and select the tag again |
| Show one tag | Select the tag under any card. Select it again to clear it. |
| Rename a page | Double-click its name, or press `F2` |
| Delete or restore a page | `Delete`, then `Ctrl+Z` |
| Clean up the arrangement | Tidy |
| Go back | `Escape` |

You choose where pages sit, and they stay there. A new page goes in the next free space beside the current page.

A tag is a plain word. A page can have several, and a tag disappears when no page uses it. Tags have no colours, nesting or settings screen. Showing one tag fades the other cards and leaves every card in its place.

The command menu, `/`, is the only search box. It finds page names, tags, text inside pages, and commands. Typing `#payments` lists the pages with that tag. Results show the thumbnail and tags. Choosing a text match opens the page at that text.

Version history uses the same view. **Version history** in the command menu lays out one page's saved versions as a row of cards, newest first. Opening a card previews it. Restoring it saves the current state as a version first.

On a phone, the page name opens the overview as two columns, and one tap opens a page. You arrange pages on a larger screen.

### Limits we accept

- There are no folders. Group pages by tag, or by where you place them.
- There are no stars and no trash tab. Deleted pages stay recoverable for 30 days through the command menu.
- Zooming out never opens the overview. People zoom out to see large boards, and it would open by accident.

## Decisions

1. **A page is a board.** There is one flat list of pages. One page is one `.excalidraw` file, one share link and one history. The previous and next page buttons step through all pages, or through one tag while it is shown.
2. **Each fact has one owner.** The overview scene owns a page's position. The page record owns its name, tags and elements.
3. **Saving merges by element version.** Two tabs can hold the same page. A save reads each changed element, keeps the newest version, and writes the result in one transaction. Sharing uses the same merge function.
4. **Extra styles never break a file.** Some fonts, line ends and tips do not exist in Excalidraw. Save the closest Excalidraw value in the normal field and the exact choice in the element's `customData`. In stage 2, confirm that Excalidraw keeps `customData` through open and save.
5. **Tool keys match Excalidraw.** The number keys pick the same tools. `DESIGN.md` lists every shortcut. `Shift` with a number picks a colour, where Excalidraw uses `Shift+1` and `Shift+2` to zoom.

### Storage

| IndexedDB store | Holds |
|---|---|
| `pages` | Id, name, tags, background, last edit time, searchable text |
| `elements` | One record per element, by page. A save writes only the elements that changed. The page cards use the page id `overview`. |
| `files` | Image data, by Excalidraw file id |
| `thumbnails` | One small image per page, redrawn when you leave the page |
| `versions` | Older copies of a page, added in stage 4 |

The database is named `canvas`. The first version used `canvas-workspace`, which Canvas does not touch.

## Stage 1: fast canvas

Build in this order. Do not start step 4 until step 3 meets its target.

1. **Project.** Bun, TypeScript, React and one HTML page. Add `bun run dev`, `bun run build` and `bun run typecheck`. Load the production build in a browser, because the first version crashed only there.
2. **Scene, view and renderer.** Element types that match Excalidraw, a grid index, the cached bitmap and one frame loop. Draw rectangles, diamonds, ellipses, lines, arrows, pen strokes, text and images, in the pencil style by default.
3. **Benchmark.** Opening `?bench` loads 10,000 mixed shapes, runs a fixed pan, zoom and drag, and prints the median, 95th percentile and worst frame. Run it on the production build in your normal browser, because an automation browser does not show real speed.
4. **Editing.** Select, box select, move, resize, rotate, delete, duplicate, undo and inline text.
5. **Saving.** Save 300ms after the last change and when the tab is hidden. Tell the user when a save fails.
6. **Interface.** Toolbar, top cards, all shortcuts, the **Line** and **Font** menus and the main menu, as `DESIGN.md` describes, in light, dark and phone layouts.

### The performance risk

Moving the cached bitmap is cheap. Redrawing it when a pan passes the 256px margin may not be. Try these in order and stop when the benchmark passes:

1. Draw pencil lines with fewer strands when they are small on screen. The pencil style draws several strands per line, so it costs more than a plain line.
2. Cache each shape's `Path2D`, and draw plain boxes for shapes under 8px.
3. When the bitmap moves, redraw only the strips that came into view.
4. Split a full redraw over several frames and show the old bitmap until it finishes.

### Done when

- The 95th percentile frame is 16ms or less for pan, zoom and drag with 10,000 shapes.
- A shape you draw is still there after a reload of the production build.
- Startup JavaScript and CSS are under 150 KB compressed.
- Startup loads four dependencies: `react`, `react-dom`, `perfect-freehand` and `fractional-indexing`.

## Later stages

| Stage | Adds | Done when |
|---|---|---|
| 2. Files | Open, save, drop and paste `.excalidraw`. Frames. PNG and SVG export. | A real file survives open and save with no lost fields, including fields Canvas does not use. |
| 3. Diagrams | Attached arrows, routing, Tidy, Mermaid paste | Two joined boxes keep their arrow through move and undo. |
| 4. Pages | Overview, tags, command menu, page controls, version history | You can make, tag, find, delete and restore pages by keyboard and on a phone. |
| 5. Sharing | Private links, live cursors, comments | An edit reaches a second browser, and the server stores only encrypted data. |

The overview waits for stage 4 because it uses Tidy from stage 3. By then the new code is thumbnails, tags and page opening.
