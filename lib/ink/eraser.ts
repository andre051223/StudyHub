import type { InkStroke } from '../types';
import { strokeHitTest } from './geometry';
import { flattenTriples, toTriples, type Triple } from './points';

export interface EraseResult {
  strokes: InkStroke[];
  changed: boolean;
}

/** Borrador de trazo completo: quita todo trazo que toque el círculo. */
export function eraseWholeStrokes(strokes: InkStroke[], x: number, y: number, radius: number): EraseResult {
  const next = strokes.filter((s) => !strokeHitTest(s, x, y, radius));
  return { strokes: next.length === strokes.length ? strokes : next, changed: next.length !== strokes.length };
}

/**
 * Inserta puntos intermedios en los tramos más largos que `maxGap`, para que
 * el borrador por área corte también un tramo que cruza el círculo sin tener
 * ningún punto dentro (trazos rápidos o simplificados).
 */
export function densify(points: Triple[], maxGap: number): Triple[] {
  if (points.length < 2 || maxGap <= 0) return points;
  const out: Triple[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, ap] = points[i - 1];
    const [bx, by, bp] = points[i];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / maxGap);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t]);
    }
    out.push(points[i]);
  }
  return out;
}

/**
 * Borrador por área: quita del trazo los puntos dentro del círculo y lo
 * divide en los tramos que quedan fuera. Los tramos de un solo punto se
 * descartan (serían una mancha). Si el círculo no toca el trazo, devuelve el
 * mismo objeto.
 */
export function splitStrokeByCircle(
  stroke: InkStroke,
  x: number,
  y: number,
  radius: number,
  newId: () => string
): InkStroke[] {
  if (!strokeHitTest(stroke, x, y, radius)) return [stroke];

  const reach = radius + stroke.size / 2;
  const points = densify(toTriples(stroke.points), Math.max(1, radius / 2));
  const runs: Triple[][] = [];
  let current: Triple[] = [];
  for (const p of points) {
    if (Math.hypot(p[0] - x, p[1] - y) <= reach) {
      if (current.length) runs.push(current);
      current = [];
    } else {
      current.push(p);
    }
  }
  if (current.length) runs.push(current);

  return runs
    .filter((run) => run.length >= 2)
    .map((run, i) => ({ ...stroke, id: i === 0 ? stroke.id : newId(), points: flattenTriples(run) }));
}

export function eraseArea(
  strokes: InkStroke[],
  x: number,
  y: number,
  radius: number,
  newId: () => string
): EraseResult {
  let changed = false;
  const next: InkStroke[] = [];
  for (const s of strokes) {
    const parts = splitStrokeByCircle(s, x, y, radius, newId);
    if (parts.length !== 1 || parts[0] !== s) changed = true;
    next.push(...parts);
  }
  return { strokes: changed ? next : strokes, changed };
}
