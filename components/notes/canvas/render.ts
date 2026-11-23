import { getStroke } from 'perfect-freehand';
import type { InkStroke } from '@/lib/types';
import { toTriples } from '@/lib/ink/points';
import { calligraphyOutline } from '@/lib/ink/calligraphy';
import { freehandOptions } from '@/lib/ink/tools';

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
 * `clear = false`: quien llama limpia solo la zona que ensució).
 */
export function prepareCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  resolution: number,
  clear = true
): CanvasRenderingContext2D | null {
  const w = Math.max(1, Math.round(width * resolution));
  const h = Math.max(1, Math.round(height * resolution));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (clear) ctx.clearRect(0, 0, w, h);
  ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
  return ctx;
}

/**
 * Resolución del canvas: escala visible × densidad de píxeles, con un techo
 * de ~16 millones de píxeles (límite práctico de Safari en iPad y de muchos
 * Android). Una página muy larga se ve algo menos nítida antes que en blanco.
 */
export function canvasResolution(width: number, height: number, scale: number): number {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const wanted = scale * dpr;
  const cap = Math.sqrt(16_000_000 / Math.max(1, width * height));
  return Math.max(0.25, Math.min(wanted, cap));
}
