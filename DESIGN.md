# Canvas design

Read this before you change any screen. Exact values live in `design/mock.css`. Open `design/editor.html`, `design/text.html`, `design/pages.html` and `design/search.html` in a browser to see them.

## The idea

A page is a white sheet on a pale desk. In the overview, each page is the same sheet drawn smaller. Opening the overview shrinks the sheet into its card, and opening a page grows it back.

The interface is black, white and neutral gray, so the drawing holds the colour.

## Depth

There are no shadows. Three things show depth:

- Close tones: the desk is darkest, and cards and the sheet are lightest.
- A 1px border around each card, with a slightly darker bottom edge.
- A border that runs from light at the top to dark at the bottom on raised buttons.

The sheet also has a 1px dotted line around it. Lines inside a card are thin and solid.

## Layout

| Part | Desktop | Phone |
|---|---|---|
| Top strip, 60px | Menu, page name, previous and next page, shape controls, search, zoom, **Share** | Menu, page name, undo, redo, **Share** |
| Tools | Left group, icons only, with undo and redo in their own group below | Bottom row, with the other tools behind the last button |
| Shape controls | Right side of the top strip | Row above the tools |
| Sheet | Fills the rest | Full width, no radius |
| Overview | Cards sit where you put them | Two columns, in the same order |

Shape controls appear only while something is selected. There is no side panel. **Line** and **Font** open as a card under their button, or above the tools on a phone. The page name opens the overview.

## Type

- The interface uses Haffer XH, mostly Medium at 14px. Second-level text is Regular in gray.
- Drawings use Gaegu Bold by default.
- Haffer is a paid font and this repository is public. Do not commit the font file.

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

- Tools use solid two-tone icons, one dark tone and one mid gray. They are drawn on a 24px grid and shown at 22px.
- Menu, search, undo, redo and options use one 2px outline. Chevrons come from RuneIcons duotone (`runeicons`, Apache-2.0). Copy the SVG into the source, so the package is not loaded at startup.
- One icon has one meaning. Never use the same icon for two actions.
- Never use a sparkles icon.
- Sidebar buttons show the icon only. The tooltip gives the name and shortcut.

## Buttons and corners

- **Share** and **New page** are dark pills. The active tool is a dark rounded tile with the same edge.
- A chosen option is a light raised tile. A hovered or highlighted row is a flat gray fill.
- The sheet and cards have a 20px radius, control groups 16px, and buttons inside them 12px. A button's radius is its group's radius minus the padding.

## Lines

| Setting | Choices |
|---|---|
| Path | Straight, curve, elbow |
| Corners | Sharp, round. Hidden for a curve. |
| Start and end | None, sharp, open, triangle, dot, bar |
| Stroke | Solid, dashed, dotted |
| Weight | Thin, medium, bold, heavy |
| Tips | Flat, round, tapered |
| Feel | Clean, light, sketchy |

A new arrow is an elbow with sharp corners, a sharp end, medium weight and the light feel. The next line keeps the last choices.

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
