/**
 * Puntos de un trazo. Se guardan aplanados `[x, y, presión, x, y, presión, …]`
 * en coordenadas lógicas de la página (ver TEXT_COLUMN_WIDTH) y redondeados a
 * 1 decimal para que el JSON pese menos.
 */

/**
 * Ancho lógico de la columna del texto con teclado (Tiptap), del título y de
 * «Ajustar al ancho». Texto, tinta y objetos comparten este sistema de
 * coordenadas, con el origen en la esquina superior izquierda de la hoja.
 */
export const TEXT_COLUMN_WIDTH = 960;
/** Ancho mínimo de la hoja: la columna del texto. Las páginas nuevas nacen así. */
export const MIN_PAGE_WIDTH = TEXT_COLUMN_WIDTH;
/** Alto inicial de una página (proporción A4 sobre TEXT_COLUMN_WIDTH). */
export const DEFAULT_PAGE_HEIGHT = 1358;
/** Ancho máximo de la hoja: 5 hojas. Lo comprueba también el CHECK de la migración 013. */
export const MAX_PAGE_WIDTH = 5 * MIN_PAGE_WIDTH;
/**
 * Alto máximo al que crece la hoja con la tinta, los objetos o el botón
 * «Ampliar hoja»: 5 hojas. El texto con teclado puede pasarlo (si no,
 * quedaría oculto) y las páginas que ya eran más altas lo conservan.
 */
export const MAX_PAGE_HEIGHT = 5 * DEFAULT_PAGE_HEIGHT;
/** Alto máximo que admite la base (CHECK de `note_canvas.page_height`). */
export const MAX_STORED_PAGE_HEIGHT = 100000;

export type Triple = [x: number, y: number, pressure: number];

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Redondea la presión a 2 decimales: con 1 se notan escalones en el grosor. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function pointCount(points: number[]): number {
  return Math.floor(points.length / 3);
}

export function toTriples(points: number[]): Triple[] {
  const out: Triple[] = [];
  for (let i = 0; i + 2 < points.length; i += 3) out.push([points[i], points[i + 1], points[i + 2]]);
  return out;
}

export function flattenTriples(triples: Triple[]): number[] {
  const out: number[] = [];
  for (const [x, y, p] of triples) out.push(round1(x), round1(y), round2(clampPressure(p)));
  return out;
}

export function clampPressure(p: number): number {
  if (!Number.isFinite(p)) return 0.5;
  return Math.min(1, Math.max(0, p));
}
