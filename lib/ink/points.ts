/**
 * Puntos de un trazo. Se guardan aplanados `[x, y, presión, x, y, presión, …]`
 * en coordenadas lógicas de la página (ancho fijo, ver PAGE_WIDTH) y
 * redondeados a 1 decimal para que el JSON pese menos.
 */

/** Ancho lógico de toda página: texto, tinta y objetos comparten este sistema. */
export const PAGE_WIDTH = 960;
/** Alto inicial de una página (proporción A4 sobre PAGE_WIDTH). */
export const DEFAULT_PAGE_HEIGHT = 1358;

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
