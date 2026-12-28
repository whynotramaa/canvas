# Canvas design

Read this before you change any screen. Exact values live in `design/mock.css`. Open `design/editor.html`, `design/pages.html` and `design/search.html` in a browser to see them.

## The idea

A page is a white sheet on a pale desk. In the overview, each page is the same sheet drawn smaller. Opening the overview shrinks the sheet into its card, and opening a page grows it back.

The interface is black, white and warm gray, so the drawing holds the colour.

## Depth

There are no shadows. Three things show depth:

- Three close tones: the desk is darkest, control groups are lighter, and the sheet is lightest.
- A 1px solid border around every control group, sheet and card.
- A 1px dotted line outside the sheet, cards and search window. Dotted lines also separate the parts of a control group.

## Layout

| Part | Desktop | Phone |
|---|---|---|
| Top strip, 60px | Menu, page name, previous and next page, shape controls, search, zoom, **Share** | Menu, page name, undo, redo, **Share** |
| Tools | Left group, icons only, with undo and redo in their own group below | Bottom row, with the other tools behind the last button |
| Shape controls | Middle of the top strip | Row above the tools |
| Sheet | Fills the rest | Full width, no radius |
| Overview | Cards sit where you put them | Two columns, in the same order |

Shape controls appear only while something is selected. There is no side panel. The page name opens the overview.

## Type

- The interface uses Haffer XH, Regular and Medium only. Most text is 14px, and the search field is 17px.
- Drawings use Excalifont by default, so `.excalidraw` files look the same here and in Excalidraw.
- Haffer is a paid font and this repository is public. Do not commit the font file. The mock-ups load the copy installed on your computer.

## Icons

- Use the duotone style of RuneIcons (`runeicons`, Apache-2.0). Copy the SVG into the source, so the package is not loaded at startup.
- One icon has one meaning. Never use the same icon for two actions.
- Never use a sparkles icon.
- RuneIcons has no pointer, rectangle, diamond, circle, line, text, eraser, stroke width or hand-drawn icon. Those are drawn to match: a 24px grid, 2px lines, one dark tone and one soft tone. Its solid search icon reads as a dot at 20px, so search is redrawn too.
- Sidebar buttons show the icon only. The tooltip gives the name and shortcut.

## Colour

- The main button and the active tool are near black, or near white in dark mode.
- Orange-red marks selection, focus and the text cursor. Nothing else uses it. There is no blue in the interface.
- Text is at least 4.5:1 against its background, including coloured text on its matching fill.
- Dark mode has its own values. It is not an inverted light mode.

### Drawing colours

There are seven: ink, gray, blue, green, amber, red and violet. Each has a stroke and a matching pale fill. Shapes use solid fills by default, not hatching.

A file always stores the light value. Dark mode changes the colour only on screen. For any other colour, such as one from an Excalidraw file, dark mode flips the lightness and keeps the hue.

## Motion

- Opening or leaving the overview moves the sheet to or from its card in 200ms.
- Menus and keyboard actions appear at once.
- With reduced motion on, nothing moves.
