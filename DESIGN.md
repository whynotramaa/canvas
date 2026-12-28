# Canvas design

Read this before you change any screen. Exact values live in `design/mock.css`. Open `design/editor.html`, `design/pages.html` and `design/search.html` in a browser to see them.

## The idea

A page is a sheet on a desk. The desk is cool gray, and the sheet is white with a 1px border and a 12px radius. The controls sit directly on the desk, so they need no boxes, borders or shadows of their own.

In the overview, each page is the same sheet drawn smaller. Opening the overview shrinks the sheet into its card, and opening a page grows it back.

The drawing holds the colour. Around it, only the active tool, the main button and the current selection are blue.

## Layout

| Part | Desktop | Phone |
|---|---|---|
| Top strip, 48px | Menu, page name, previous and next page, shape controls, search, zoom, **Share** | Menu, page name, undo, redo, **Share** |
| Tools | Left rail, 52px, with undo and redo at the bottom | Bottom row, with the other tools under **More tools** |
| Shape controls | Middle of the top strip | Row above the tools, with a 1px line between them |
| Sheet | Fills the rest, with 8px of desk on the right and bottom | Full width, no radius |
| Overview | Cards sit where you put them | Two columns, in the same order |

Shape controls appear only while something is selected. Each button opens a small menu. There is no side panel. The page name has a chevron, because it is the button that opens the overview.

Only menus and the search window may cover the sheet.

## Type

- The interface uses Hanken Grotesk at four sizes: 10px for tool keys, 13px for controls, 14px for names, and 16px for the search field. Weights are 500 and 600.
- Drawings use Excalifont by default. The interface never does.

## Colour

- Text is at least 4.5:1 against its background, including coloured text on its matching fill.
- Dark mode has its own values. It is not an inverted light mode.
- `#0a84ff` marks selection and focus. Buttons use a darker blue gradient, because white text on `#0a84ff` is only 3.7:1.

### Drawing colours

There are seven: ink, gray, blue, green, amber, red and violet. Each has a stroke and a matching pale fill. Shapes use solid fills by default, not hatching.

A file always stores the light value. Dark mode changes the colour only on screen. For any other colour, such as one from an Excalidraw file, dark mode flips the lightness and keeps the hue.

## Icons and corners

- Icons are 20px, drawn with a 1.5px line, and written as inline SVG. No icon package.
- An icon button is 36px, or 44px on a phone. It has a tooltip that shows its name and shortcut. On desktop, each tool also shows its key in the corner.
- The sheet and menus have a 12px radius. Buttons have 8px. Rows inside a menu follow the outer radius minus the padding.

## Motion

- Opening or leaving the overview moves the sheet to or from its card in 200ms.
- Menus and keyboard actions appear at once.
- With reduced motion on, nothing moves.

## Never

Shadows, floating toolbars, a box inside a box, cream paper, serif titles, sparkles icons, or decoration on the empty canvas.
