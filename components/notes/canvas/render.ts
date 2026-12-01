import { getStroke } from 'perfect-freehand';
import type { InkStroke } from '@/lib/types';
import { toTriples } from '@/lib/ink/points';
import { calligraphyOutline } from '@/lib/ink/calligraphy';
import { freehandOptions } from '@/lib/ink/tools';
import { boxesIntersect, strokeBounds, type Box } from '@/lib/ink/geometry';
import { MAX_CANVAS_PIXELS, sameWindow, type RenderWindow } from '@/lib/ink/viewport';

/**
 * Dibujo de trazos sobre <canvas>. Separado del componente para que la capa
 * estática, la del resaltador, la del trazo en curso y la vista previa del
 * grosor usen exactamente el mismo render.
 */

/**
 * Contornos ya calculados de los trazos terminados. Los trazos son inmutables
 * (mover, escalar o borrar crea trazos nuevos), así que el objeto sirve de
 * clave. Sin esta caché cada trazo nuevo recalculaba con perfect-freehand el
 * contorno de todos los anteriores, y en una página larga el hilo principal
 * se quedaba ocupado justo cuando llegaba el siguiente toque del lápiz.
 */
const pathCache = new WeakMap<InkStroke, Path2D | null>();

/** Contorno del trazo como Path2D, con curvas cuadráticas entre puntos. */
export function strokePath(stroke: InkStroke, last = true): Path2D | null {
  // Solo se guardan los trazos terminados: el trazo en curso cambia en cada fotograma.
  if (last) {
    const cached = pathCache.get(stroke);
    if (cached !== undefined) return cached;
  }
  const path = buildStrokePath(stroke, last);
  if (last) pathCache.set(stroke, path);
  return path;
}

function buildStrokePath(stroke: InkStroke, last: boolean): Path2D | null {
  const triples = toTriples(stroke.points);
  if (triples.length === 0) return null;

  const outline =
    stroke.tool === 'calligraphy'
      ? calligraphyOutline(triples, stroke.size)
      : getStroke(triples, freehandOptions(stroke.tool, stroke.size, hasRealPressure(triples), last));
  if (outline.length < 2) return null;

  const path = new Path2D();
  const [x0, y0] = outline[0];
  path.moveTo(x0, y0);
  for (let i = 0; i < outline.length; i++) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[(i + 1) % outline.length];
    path.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
  }
  path.closePath();
  return path;
}

/**
 * Los punteros sin presión real informan 0.5 constante (ratón) o 0/1 (algunos
 * dedos). Si todos los puntos tienen la misma presión, se simula por velocidad.
 */
function hasRealPressure(triples: [number, number, number][]): boolean {
  if (triples.length < 2) return false;
  const first = triples[0][2];
  return triples.some((t) => Math.abs(t[2] - first) > 0.01);
}

let pencilNoise: CanvasPattern | null | undefined;

/** Textura del grafito: motas del color del papel sobre el trazo. */
function getPencilNoise(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (pencilNoise !== undefined) return pencilNoise;
  const tile = document.createElement('canvas');
  tile.width = 48;
  tile.height = 48;
  const t = tile.getContext('2d');
  if (!t) return (pencilNoise = null);
  // Pseudoaleatorio determinista: la textura no cambia entre renders.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 260; i++) {
    t.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.45})`;
    t.fillRect(Math.floor(rand() * 48), Math.floor(rand() * 48), 1, 1);
  }
  return (pencilNoise = ctx.createPattern(tile, 'repeat'));
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: InkStroke, last = true) {
  const path = strokePath(stroke, last);
  if (!path) return;
  ctx.save();
  ctx.globalAlpha = stroke.opacity;
  ctx.fillStyle = stroke.color;
  ctx.fill(path);
  if (stroke.tool === 'pencil') {
    const noise = getPencilNoise(ctx);
    if (noise) {
      ctx.clip(path);
      ctx.globalAlpha = 1;
      ctx.fillStyle = noise;
      ctx.fill(path);
    }
  }
  ctx.restore();
}

/**
 * Prepara un canvas para dibujar en coordenadas lógicas: ajusta su resolución
 * interna a `resolution` píxeles por unidad lógica y limpia (salvo con
 * `clear = false`: quien llama limpia solo la zona que ensució). El lienzo
 * cubre `width` × `height` unidades a partir de (`originX`, `originY`): se
 * dibuja siempre en coordenadas de la hoja.
 */
export function prepareCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  resolution: number,
  clear = true,
  originX = 0,
  originY = 0
): CanvasRenderingContext2D | null {
  const w = Math.max(1, Math.round(width * resolution));
  const h = Math.max(1, Math.round(height * resolution));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (clear) ctx.clearRect(0, 0, w, h);
  ctx.setTransform(resolution, 0, 0, resolution, -originX * resolution, -originY * resolution);
  return ctx;
}

/** Prepara un lienzo que pinta una ventana de la hoja (ver lib/ink/viewport.ts). */
export function prepareWindow(canvas: HTMLCanvasElement, win: RenderWindow, clear = true): CanvasRenderingContext2D | null {
  return prepareCanvas(canvas, win.width, win.height, win.resolution, clear, win.x, win.y);
}

/** Coloca el elemento <canvas> sobre la zona de la hoja que pinta (unidades lógicas). */
export function placeCanvas(canvas: HTMLCanvasElement, win: RenderWindow) {
  canvas.style.left = `${win.x}px`;
  canvas.style.top = `${win.y}px`;
  canvas.style.width = `${win.width}px`;
  canvas.style.height = `${win.height}px`;
}

// ── Capas estáticas con repintado parcial ─────────────────────

/** Lo pintado en una capa estática, para repintar solo lo que cambió. */
export interface PaintedLayer {
  strokes: InkStroke[];
  win: RenderWindow;
}

const paintBoundsCache = new WeakMap<InkStroke, Box>();

/**
 * Zona que puede manchar un trazo: su caja más un margen para el contorno de
 * perfect-freehand (puede pasar del grosor nominal) y la pluma caligráfica.
 */
function paintBounds(stroke: InkStroke): Box {
  let b = paintBoundsCache.get(stroke);
  if (!b) {
    const raw = strokeBounds(stroke);
    const pad = stroke.size + 4;
    b = { minX: raw.minX - pad, minY: raw.minY - pad, maxX: raw.maxX + pad, maxY: raw.maxY + pad };
    paintBoundsCache.set(stroke, b);
  }
  return b;
}

/** Caja de los trazos que entraron o salieron de la lista; null si no cambió ninguno. */
function changedArea(before: InkStroke[], after: InkStroke[]): Box | null {
  const was = new Set(before);
  const is = new Set(after);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (s: InkStroke) => {
    const b = paintBounds(s);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  };
  for (const s of before) if (!is.has(s)) add(s);
  for (const s of after) if (!was.has(s)) add(s);
  return maxX >= minX && maxY >= minY ? { minX, minY, maxX, maxY } : null;
}

/** Si la zona sucia pasa de esta fracción de la ventana, se repinta entera. */
const FULL_REPAINT_FRACTION = 0.5;

/**
 * Pinta `strokes` en la capa, que cubre la ventana `win` de la hoja (solo se
 * dibujan los trazos que la tocan). Si el lienzo y la ventana son los de la
 * vez anterior, solo se limpia y se repinta la zona de los trazos que
 * entraron o salieron (con todos los que la tocan, en su orden): borrar un
 * trazo en una página llena no obliga a limpiar el lienzo entero y redibujar
 * cada trazo en cada movimiento del lápiz. Si la ventana cambió (desplazar
 * fuera de ella, zoom confirmado, hoja que crece), se repinta entera.
 */
export function paintLayer(
  canvas: HTMLCanvasElement,
  prev: PaintedLayer | null,
  strokes: InkStroke[],
  win: RenderWindow
): PaintedLayer {
  const next: PaintedLayer = { strokes, win };
  const res = win.resolution;
  const w = Math.max(1, Math.round(win.width * res));
  const h = Math.max(1, Math.round(win.height * res));
  const same = prev !== null && sameWindow(prev.win, win) && canvas.width === w && canvas.height === h;

  if (same && prev.strokes === strokes) return next;

  const d = same ? changedArea(prev.strokes, strokes) : null;
  if (same && !d) return next;

  const winBox: Box = { minX: win.x, minY: win.y, maxX: win.x + win.width, maxY: win.y + win.height };
  if (!d || (d.maxX - d.minX) * (d.maxY - d.minY) > win.width * win.height * FULL_REPAINT_FRACTION) {
    const ctx = prepareWindow(canvas, win);
    if (ctx) for (const s of strokes) if (boxesIntersect(paintBounds(s), winBox)) drawStroke(ctx, s);
    return next;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return next;
  // Rectángulo en píxeles enteros del lienzo: los bordes no quedan a medio
  // pixel (sin costuras) y lo que se limpia es exactamente lo que se repinta.
  const x0 = Math.max(0, Math.floor((d.minX - win.x) * res));
  const y0 = Math.max(0, Math.floor((d.minY - win.y) * res));
  const x1 = Math.min(w, Math.ceil((d.maxX - win.x) * res));
  const y1 = Math.min(h, Math.ceil((d.maxY - win.y) * res));
  if (x1 <= x0 || y1 <= y0) return next;
  const region: Box = { minX: win.x + x0 / res, minY: win.y + y0 / res, maxX: win.x + x1 / res, maxY: win.y + y1 / res };

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  ctx.setTransform(res, 0, 0, res, -win.x * res, -win.y * res);
  for (const s of strokes) if (boxesIntersect(paintBounds(s), region)) drawStroke(ctx, s);
  ctx.restore();
  return next;
}

/** Píxeles del lienzo por unidad lógica que pide la pantalla a esta escala. */
export function wantedResolution(scale: number): number {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  return scale * dpr;
}

/**
 * Resolución de un canvas que cubre una zona entera (vista previa del
 * cuaderno): escala visible × densidad, con un techo de ~16 millones de
 * píxeles (límite práctico de Safari en iPad y de muchos Android). La página
 * usa ventanas (lib/ink/viewport.ts) y no pierde nitidez.
 */
export function canvasResolution(width: number, height: number, scale: number): number {
  const wanted = wantedResolution(scale);
  const cap = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, width * height));
  return Math.max(0.25, Math.min(wanted, cap));
}
