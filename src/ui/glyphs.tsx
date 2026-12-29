import type { ReactNode } from 'react';
import type { Path, Slop, Style } from '../look';
import type { Ends } from '../state';
import type { Pt } from '../types';
import { create } from '../files';
import { ink, PathText } from '../ink';

export const drawn = (points: Pt[], width: number, seed = 7) =>
  ink(create('line', { seed, points, strokeWidth: width, width: 1, height: 1 }), true, () => new PathText()).map(
    (l, i) => <path key={i + width + ':' + points[0]} d={l.path.d} strokeWidth={l.width} opacity={l.alpha} />,
  );
export const Glyph = ({ children }: { children: ReactNode }) => (
  <svg className="g" viewBox="0 0 56 24" aria-hidden="true">
    {children}
  </svg>
);
const wave: Pt[] = Array.from({ length: 12 }, (_, i) => [6 + i * 4, 12 - Math.sin((i / 11) * Math.PI * 2) * 5]);
export const bend: Pt[] = Array.from({ length: 11 }, (_, i) => {
  const t = i / 10;
  return [8 + 40 * t, 19 - 14 * (t * t * (3 - 2 * t))];
});
export const tip = (x: number, y: number, k: number) => (
  <>
    {drawn(
      [
        [x, y],
        [x - k * 8, y - 6],
      ],
      1.6,
      3,
    )}
    {drawn(
      [
        [x, y],
        [x - k * 8, y + 6],
      ],
      1.6,
      5,
    )}
  </>
);
const flat: Pt[] = [
  [7, 12],
  [49, 12],
];
export const STYLES: [Style, string, ReactNode][] = [
  ['pencil', 'Pencil', <Glyph>{drawn(wave, 2.2)}</Glyph>],
  [
    'pen',
    'Pen',
    <Glyph>
      <path d="M6 12C13 3 21 3 28 12S43 21 50 12" strokeWidth="2" />
    </Glyph>,
  ],
  [
    'marker',
    'Highlighter',
    <Glyph>
      <path d="M12 12H44" stroke="var(--hl)" strokeWidth="13" />
    </Glyph>,
  ],
  [
    'dashed',
    'Dashed',
    <Glyph>
      <path d="M6 12H50" strokeWidth="2" strokeDasharray="6 6" />
    </Glyph>,
  ],
];
export const PATHS: [Path, string, ReactNode][] = [
  [
    'straight',
    'Straight',
    <Glyph>
      {drawn(
        [
          [8, 19],
          [48, 5],
        ],
        2,
      )}
    </Glyph>,
  ],
  ['curve', 'Curve', <Glyph>{drawn(bend, 2)}</Glyph>],
  [
    'elbow',
    'Elbow',
    <Glyph>
      {drawn(
        [
          [8, 19],
          [28, 19],
          [28, 5],
          [48, 5],
        ],
        2,
      )}
    </Glyph>,
  ],
];
export const ENDS: [Ends, string, ReactNode][] = [
  ['none', 'No arrow', <Glyph>{drawn(flat, 2)}</Glyph>],
  [
    'arrow',
    'Arrow',
    <Glyph>
      {drawn(flat, 2)}
      {tip(49, 12, 1)}
    </Glyph>,
  ],
  [
    'both',
    'Both ends',
    <Glyph>
      {drawn(flat, 2)}
      {tip(49, 12, 1)}
      {tip(7, 12, -1)}
    </Glyph>,
  ],
];
export const WIDE: [number, string, ReactNode][] = [
  [1, 'Thin', <Glyph>{drawn(flat, 1)}</Glyph>],
  [2, 'Medium', <Glyph>{drawn(flat, 2.2)}</Glyph>],
  [4, 'Bold', <Glyph>{drawn(flat, 4)}</Glyph>],
];
export const SLOPS: [Slop, string, ReactNode][] = [
  [
    0,
    'Neat',
    <Glyph>
      <path d="M7 12H49" strokeWidth="2" />
    </Glyph>,
  ],
  [
    1,
    'Sketchy',
    <Glyph>
      <path d="M7 13C16 9 22 15 31 12S43 10 49 12" strokeWidth="2" />
    </Glyph>,
  ],
  [
    2,
    'Sloppy',
    <Glyph>
      <path d="M7 14C15 5 20 19 29 11S42 7 49 13M8 11C18 16 24 7 34 13S45 14 48 10" strokeWidth="1.6" />
    </Glyph>,
  ],
];
export const FILLS: ['solid' | 'hatch', string, ReactNode][] = [
  [
    'solid',
    'Solid',
    <Glyph>
      <rect x="14" y="3" width="28" height="18" rx="5" strokeWidth="1.6" fill="var(--ink)" />
    </Glyph>,
  ],
  [
    'hatch',
    'Hatched',
    <Glyph>
      <rect x="14" y="3" width="28" height="18" rx="5" strokeWidth="1.6" />
      <path d="M18 19L27 5M25 19L34 5M32 19L39 8" strokeWidth="1.2" />
    </Glyph>,
  ],
];
