# Canvas design

Read this before you change any screen. Exact values live in `design/mock.css`. Open `design/components.html` in a browser to see each part alone. The other files in `design/` show the parts together.

## The idea

The drawing fills the window. A few small white cards sit on top of it, each with one very thin border.

In the overview, each page is a card too. Opening the overview shrinks the page into its card, and opening a page grows it back.

The interface is black and white, so the drawing holds all the colour.

## Borders

Every card has a 1px border in one flat gray. Cards have no shadows, gradients, dotted outlines or darker edges.

## Layout

| Place | Desktop | Phone |
|---|---|---|
| Top left | Menu, page name | The same |
| Top right | Search, **Share** | Undo, redo, **Share** |
| Bottom centre | Toolbar | The same, with fewer tools and a **More tools** button |
| Above the toolbar | Controls for the selected shape | The same |
| Bottom left | Undo, redo | Moved to the top |
| Bottom right | Zoom | Pinch to zoom |

There is no sidebar.

The controls for a selected shape always have the same order: colours, one style button, then **More**. The style button opens a card above it. For a line it opens line styles, and for text it opens fonts. Nothing shows here when nothing is selected.

In the overview, cards sit where you put them. A phone shows them in two columns, in the same order.

## Type

- The interface uses Haffer XH, mostly Medium at 13px. Second-level text is Regular in gray.
- Drawings use Gaegu Bold by default.
- Haffer is a paid font and this repository is public. Do not commit the font file. Visitors without it see Funnel Sans in the interface too.

### Fonts for drawings

| Group | Fonts |
|---|---|
| Handwritten | Gaegu, Excalifont, Patrick Hand, Kalam |
| Sans | Haffer, Matter, Funnel Sans, Google Sans Flex |
| Serif | Apple Garamond, Coconat, Goudy Bookletter, Behind The Nineties |
| Mono | Geist Mono, iA Writer Mono |

Each name in the menu is drawn in its own font. A font file loads when a drawing first uses it.

Haffer, Matter, Apple Garamond and Behind The Nineties load from the computer, not from the site. The menu hides them when they are not installed. Someone who opens a drawing without the font sees Funnel Sans or Goudy Bookletter instead. Check the licence of every other font before the site serves it.

## Icons

- An icon is a rounded 1.6px line in one colour, with circular curves and no fill. Never add a second colour, on the active tool either.
- Undo, menu, chevrons, plus and minus come from Lucide (ISC). The rest are drawn for Canvas. Copy the SVG into the source, so no icon package loads.
- Icons are drawn on a 24px grid with round corners and ends, and shown at 20px.
- One icon has one meaning. Never use a sparkles icon.
- Toolbar buttons show the icon alone. The tooltip gives the name and the key.

## Tooltips

Every icon button has a tooltip from `src/ui/tips.tsx`. Never use the browser's `title`.

- It is a small card with the name, then the key in a gray outline. It has the same thin border as other cards and no arrow, shadow or animation.
- The first one waits 500ms. After that they are warm, so the next one opens at once until none has been open for 400ms.
- It opens below a control in the top half of the window and above one in the bottom half, and stays 8px inside the edges.
- Keyboard focus opens it too. A click, a key or scrolling closes it. Touch never opens it.

To add one, spread `hint(name, keys)` on the control.

## Buttons and corners

- **Share** and **New page** are flat black pills. The active tool is a flat black tile.
- Hovered and chosen items have a flat pale gray fill.
- Large cards have a 20px radius, toolbars 16px, and buttons inside them 12px.

## Lines

| Setting | Choices |
|---|---|
| Style | Pencil, pen, highlighter, dashed |
| Sloppiness | Neat (default, no line or shape is squiggly unless chosen), sketchy, sloppy |
| Path | Straight (default, also between shapes and in pasted charts), curve, elbow |
| Ends | None, arrow, both |
| Width | Thin, medium, bold |

Pencil is the default. A pencil line is several fine strands that meet in a point at both ends, with small gaps that look like graphite. Shapes use the same line, and their corners cross slightly.

A file may use a line style that is not in this table, such as a dotted line. Canvas draws it and saves it unchanged.

## Colour

- The main button and the active tool are near black, or near white in dark mode.
- A selection is a fine dotted outline, 4px outside the shape, with a 4px dot on each corner. It has no solid frame and no ring handles. New text starts at 16px.
- Every card in the top and bottom bars is 48px tall, and its content is centred.
- Selection, focus and the text cursor use the ink colour, which is black in light mode and white in dark mode. The interface has no accent colour.
- Text shows only a blinking cursor while you type. There is no box or background behind it, and opening text puts the cursor at the end without selecting it. The selection outline is hidden until you finish.
- **Back to content** appears above the toolbar when no shape is in view.
- Text is at least 4.5:1 against its background, including coloured text on its matching fill.
- Dark mode has its own values. It is not an inverted light mode.

### Drawing colours

There are seven: ink, gray, blue, green, amber, red and violet. Each has a stroke and a matching pale fill. The background is chosen apart from the line: no fill, one of six pale colours, or any colour of your own. Shapes, text, frames and the page can have one. The highlighter is yellow unless you choose another colour.

Canvas follows the system theme until someone uses the sun or moon button beside Search, the menu item or `Alt` + `T`. Choosing the system's own theme again goes back to following it.

A file always stores the light value. Dark mode changes the colour only on screen. For any other colour, such as one from an Excalidraw file, dark mode flips the lightness and keeps the hue. It then adjusts the lightness until text and lines are as readable as in light mode, up to 4.5:1. The page and the drawing change theme in the same frame.

The selection, frame names and comment pins use whichever ink reads better on the page colour, because a page can be dark in light mode.

## Keyboard

Every drawing and editing action has a shortcut of one or two keys. A few less common ones use three, where Excalidraw does. File actions are in the menu. The groups follow one rule:

- The first letter of a tool picks it, as in Excalidraw. `V` is select and `O` is ellipse. The numbers work too.
- `Shift` and a number pick a colour, in the order the colours appear.
- `Alt` and a letter change a style, or act on a page.
- `Ctrl` and a letter edit, as in other apps. On a Mac, use `Cmd`.

No button, menu or search row shows its shortcut. The key is in the tooltip, and `?` opens the full list. In a menu, use the arrow keys and `Enter`.

Nothing needs a mouse except freehand drawing, erasing, joining two shapes that already exist and choosing several shapes one by one. Pick a tool and press `Enter` to place a shape in the middle of the view. `Tab` moves through the shapes, then on to the buttons. `Esc` returns to the drawing. `Ctrl` + `Shift` and an arrow key resize one shape, or line up the edges of several.

Do not use these keys, because browsers need them:

- `Alt` and a number, which switches tabs in Chrome and Firefox on Linux.
- `Alt` with B, D, E, F, H, S, T or V, which open browser menus or the address bar.
- `Ctrl` with a number, L, N, R, T or W.

`Ctrl` + `D` and `Ctrl` + `G` replace a browser shortcut while the canvas has focus, as they do in Excalidraw. Read letters and numbers by key position, so `Alt` works on a Mac. Test the full list in Chrome, Firefox and Safari in stage 1.

While `Ctrl` is held, every arrow press adds one more shape to the one you started from, and the new shapes spread out evenly. Another direction starts another set. Letting go selects the first new shape, and one undo removes them all. `Alt` + `Arrow` follows the arrows, then moves between shapes joined to the same one.

Repeat `Alt` + `W`, `A`, `R` or `X` to move to the next font in that group. While you type text, only shortcuts with `Ctrl` or `Alt` work.

### Tools

| Action | Keys |
|---|---|
| Select | `V` or `1` |
| Rectangle | `R` or `2` |
| Diamond | `D` or `3` |
| Ellipse | `O` or `4` |
| Arrow | `A` or `5` |
| Line | `L` or `6` |
| Pencil | `P` or `7` |
| Text | `T` or `8` |
| Image | `I` or `9` |
| Eraser | `E` or `0` |
| Hand | `H` |

### Colours

| Action | Keys |
|---|---|
| Ink | `Shift` + `1` |
| Gray | `Shift` + `2` |
| Blue | `Shift` + `3` |
| Green | `Shift` + `4` |
| Amber | `Shift` + `5` |
| Red | `Shift` + `6` |
| Violet | `Shift` + `7` |
| Fill on or off | `Alt` + `I` |
| Background colour | `B` |

### Lines

| Action | Keys |
|---|---|
| Pencil | `Alt` + `P` |
| Pen | `Alt` + `O` |
| Highlighter | `Alt` + `M` |
| Dashed | `Alt` + `-` |
| Sloppiness | `S` |
| Next path | `Alt` + `L` |
| Next arrow end | `Alt` + `.` |
| Thinner | `[` |
| Thicker | `]` |

### Text

| Action | Keys |
|---|---|
| Edit text | `Enter` |
| Handwritten | `Alt` + `W` |
| Sans | `Alt` + `A` |
| Serif | `Alt` + `R` |
| Mono | `Alt` + `X` |
| Smaller | `[` |
| Larger | `]` |

### Edit

| Action | Keys |
|---|---|
| Undo | `Ctrl` + `Z` |
| Redo | `Ctrl` + `Y` |
| Copy | `Ctrl` + `C` |
| Paste | `Ctrl` + `V` |
| Duplicate | `Ctrl` + `D` |
| Copy by dragging | `Alt` + drag |
| Copy style | `Ctrl` + `Alt` + `C` |
| Paste style | `Ctrl` + `Alt` + `V` |
| Group or ungroup | `Ctrl` + `G` |
| Resize | `Ctrl` + `Shift` + `Arrow` |
| Put in a frame | `Alt` + `G` |
| Bring to front | `Alt` + `]` |
| Send to back | `Alt` + `[` |
| Select all | `Ctrl` + `A` |
| Delete | `Delete` |
| More | `Alt` + `Y` |

### Flowcharts

| Action | Keys |
|---|---|
| Next shape | `Tab` |
| Add a joined shape | `Ctrl` + `Arrow` |
| Add several from one shape | Hold `Ctrl`, press `Arrow` again |
| Go to a joined shape | `Alt` + `Arrow` |
| Change shape | `C` |
| Line up several | `Ctrl` + `Shift` + `Arrow` |
| Tidy | `Alt` + `Z` |

### Pages and view

| Action | Keys |
|---|---|
| All pages | `` ` `` |
| New page | `Alt` + `N` |
| Previous page | `Alt` + `J` |
| Next page | `Alt` + `K` |
| Search and commands | `Ctrl` + `K` or `/` |
| Share | `Alt` + `U` |
| Comment | `Alt` + `C` |
| Rename page | `F2` |
| Tag pages, in the overview | `#` |
| Light or dark | `Alt` + `T` |
| Menu | `Alt` + `Q` |
| Zoom in | `+` |
| Zoom out | `-` |
| Fit page | `Shift` + `0` |
| Actual size | `Shift` + `9` |
| Close or stop | `Esc` |
| All shortcuts | `?` |

## Motion

- Opening or leaving the overview moves the sheet to or from its card in 200ms.
- Menus and keyboard actions appear at once.
- With reduced motion on, nothing moves.
