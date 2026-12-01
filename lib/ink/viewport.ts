import type { Box } from './geometry';
import type { PageSize } from './page';

/**
 * Ventana de render de las capas de tinta (resaltador, tinta y trazo en
 * curso). Una hoja de 4800 × 6790 tiene 32,6 millones de unidades: un
 * <canvas> de toda la hoja con la nitidez de la tablet (densidad 2) pasaría
 * de 130 Mpx, y el límite práctico (Safari en iPad, muchos Android) es de
 * unos 16 Mpx. Antes el lienzo cubría siempre la hoja entera y, al pasar del
 * límite, se bajaba la resolución: la tinta se veía borrosa.
 *
 * Ahora cada capa cubre solo una **ventana**: si la hoja entera cabe en el
 * presupuesto con la resolución pedida, la hoja entera (como siempre, sin
 * repintar al desplazar); si no, la zona visible más un margen, que se
 * recoloca y se repinta cuando la vista sale de ella. La resolución es
 * siempre la pedida (escala × densidad); solo si ni la zona visible cabe
 * (pantallas de más de 16 Mpx) se rebaja.
 */

/** Píxeles máximos de un <canvas>. */
export const MAX_CANVAS_PIXELS = 16_000_000;
/** Margen alrededor de lo visible, en fracción de la vista, por cada lado. */
export const WINDOW_MARGIN = 0.25;
/** Resolución mínima (px de lienzo por unidad lógica). */
export const MIN_RESOLUTION = 0.25;

/** Zona de la hoja que pinta un lienzo (unidades lógicas) y su resolución. */
export interface RenderWindow {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Píxeles del lienzo por unidad lógica. */
  resolution: number;
}

export function clipToPage(b: Box, page: PageSize): Box | null {
  const minX = Math.max(0, b.minX);
  const minY = Math.max(0, b.minY);
  const maxX = Math.min(page.width, b.maxX);
  const maxY = Math.min(page.height, b.maxY);
  return maxX > minX && maxY > minY ? { minX, minY, maxX, maxY } : null;
}

/** Ventana en unidades enteras (bordes estables entre repintados). */
function toWindow(b: Box, resolution: number): RenderWindow {
  const x = Math.floor(b.minX);
  const y = Math.floor(b.minY);
  return { x, y, width: Math.ceil(b.maxX) - x, height: Math.ceil(b.maxY) - y, resolution };
}

function pixels(w: RenderWindow): number {
  return w.width * w.height * w.resolution * w.resolution;
}

export function isWholePage(w: RenderWindow, page: PageSize): boolean {
  return w.x === 0 && w.y === 0 && w.width === page.width && w.height === page.height;
}

export function sameWindow(a: RenderWindow, b: RenderWindow): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.resolution === b.resolution;
}

/**
 * Ventana para la zona `visible` de la hoja (unidades lógicas, puede salirse
 * de la hoja) con `wanted` px de lienzo por unidad.
 */
export function renderWindow(visible: Box, page: PageSize, wanted: number, maxPixels = MAX_CANVAS_PIXELS): RenderWindow {
  const res = Math.max(MIN_RESOLUTION, wanted);
  const whole: RenderWindow = { x: 0, y: 0, width: page.width, height: page.height, resolution: res };
  if (pixels(whole) <= maxPixels) return whole;

  // La hoja no se ve (p. ej. desplazada fuera de la vista): una ventana
  // mínima en la esquina más cercana, para no pintar nada de más.
  const v =
    clipToPage(visible, page) ??
    (() => {
      const x = Math.min(Math.max(0, visible.minX), page.width - 1);
      const y = Math.min(Math.max(0, visible.minY), page.height - 1);
      return { minX: x, minY: y, maxX: x + 1, maxY: y + 1 };
    })();
  const vw = v.maxX - v.minX;
  const vh = v.maxY - v.minY;
  // Margen completo; si no cabe en el presupuesto, menos margen; nunca menos resolución.
  for (const k of [1, 0.5, 0.25, 0]) {
    const mx = vw * WINDOW_MARGIN * k;
    const my = vh * WINDOW_MARGIN * k;
    const b = clipToPage({ minX: v.minX - mx, minY: v.minY - my, maxX: v.maxX + mx, maxY: v.maxY + my }, page) ?? v;
    const w = toWindow(b, res);
    if (pixels(w) <= maxPixels) return w;
  }
  // Ni lo visible cabe con esa resolución (pantalla enorme a mucho zoom).
  const w = toWindow(v, res);
  return { ...w, resolution: Math.max(MIN_RESOLUTION, Math.sqrt(maxPixels / Math.max(1, w.width * w.height))) };
}

/** Si la ventana cubre toda la parte visible de la hoja. */
export function windowCovers(w: RenderWindow, visible: Box, page: PageSize): boolean {
  const v = clipToPage(visible, page);
  if (!v) return true;
  return v.minX >= w.x && v.minY >= w.y && v.maxX <= w.x + w.width && v.maxY <= w.y + w.height;
}

/**
 * Ventana nueva si hace falta recolocar o repintar las capas; null si la
 * actual sirve. Hace falta si no había, si cambió la resolución (zoom
 * confirmado), si la hoja entera vuelve a caber (o cambió de tamaño y cabía)
 * o si lo visible se salió de la ventana.
 */
export function nextWindow(current: RenderWindow | null, visible: Box, page: PageSize, wanted: number): RenderWindow | null {
  const next = renderWindow(visible, page, wanted);
  if (!current) return next;
  if (sameWindow(current, next)) return null;
  if (next.resolution !== current.resolution) return next;
  if (isWholePage(next, page)) return next;
  return windowCovers(current, visible, page) ? null : next;
}
