import gaegu from './fonts/gaegu.woff2';
import excalifont from './fonts/excalifont.woff2';
import patrick from './fonts/patrick-hand.woff2';
import kalam from './fonts/kalam.woff2';
import funnel from './fonts/funnel-sans.woff2';
import google from './fonts/google-sans-flex.woff2';
import coconat from './fonts/coconat.woff2';
import goudy from './fonts/goudy-bookletter.woff2';
import geist from './fonts/geist-mono.woff2';
import writer from './fonts/ia-writer-mono.woff2';

export const FACES: Record<string, string> = {
  Gaegu: gaegu,
  Excalifont: excalifont,
  'Patrick Hand': patrick,
  Kalam: kalam,
  'Funnel Sans': funnel,
  'Google Sans Flex': google,
  Coconat: coconat,
  'Goudy Bookletter': goudy,
  'Geist Mono': geist,
  'iA Writer Mono': writer,
};
const RANGES: Record<string, string> = {
  'Funnel Sans': '300 800',
  'Google Sans Flex': '1 1000',
  'Geist Mono': '100 900',
  Gaegu: '700',
};
const LOCAL: Record<string, string[]> = {
  Matter: ['Matter VF', 'MatterVF'],
  'Apple Garamond': ['Apple Garamond', 'AppleGaramond'],
  'Behind The Nineties': ['Behind The Nineties', 'BehindTheNineties', 'BehindTheNineties-Regular'],
};
export function addFaces() {
  for (const [name, url] of Object.entries(FACES))
    document.fonts.add(
      new FontFace(name, `url("${new URL(url, document.baseURI)}")`, {
        weight: RANGES[name] ?? '400',
        display: 'swap',
      }),
    );
  for (const [name, list] of Object.entries(LOCAL))
    document.fonts.add(new FontFace(name, list.map(l => `local("${l}")`).join(',')));
}
