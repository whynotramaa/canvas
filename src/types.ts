export type Pt = [number, number];
export type Box = [number, number, number, number];
export interface Binding {
  elementId: string;
  focus?: number;
  gap?: number;
  fixedPoint?: Pt | null;
  [key: string]: unknown;
}
export interface Note {
  by: string;
  text: string;
  at: number;
}
export interface Custom {
  page?: string;
  snap?: string;
  font?: string;
  wobble?: 0 | 1 | 2;
  marker?: 1;
  was?: string;
  back?: string;
  path?: string;
  [key: string]: unknown;
}
export interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: string;
  strokeWidth: number;
  strokeStyle: string;
  roughness: number;
  opacity: number;
  groupIds: string[];
  frameId: string | null;
  index: string;
  roundness: { type: number; value?: number } | null;
  seed: number;
  version: number;
  versionNonce: number;
  isDeleted: boolean;
  boundElements: { id: string; type: string }[] | null;
  updated: number;
  link: string | null;
  locked: boolean;
  customData?: Custom;
  text?: string;
  originalText?: string;
  fontSize?: number;
  fontFamily?: number;
  textAlign?: string;
  verticalAlign?: string;
  containerId?: string | null;
  lineHeight?: number;
  autoResize?: boolean;
  points?: Pt[];
  startBinding?: Binding | null;
  endBinding?: Binding | null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
  elbowed?: boolean;
  pressures?: number[];
  simulatePressure?: boolean;
  fileId?: string | null;
  status?: string;
  scale?: Pt;
  crop?: { x: number; y: number; width: number; height: number; naturalWidth: number; naturalHeight: number } | null;
  name?: string | null;
  notes?: Note[];
  [key: string]: unknown;
}
export interface FileData {
  id: string;
  mimeType: string;
  dataURL: string;
  created: number;
}
