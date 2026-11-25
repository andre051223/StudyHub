import type { InkStroke } from '../types';
import { strokeHitTest } from './geometry';
import { round1, round2, type Triple } from './points';

export interface EraseResult {
  strokes: InkStroke[];
  changed: boolean;
}

/**
 * Margen con el que el borrador por área corta más allá del círculo que
 * detecta el impacto. Los puntos de corte se redondean a 0,1 y podían quedar
 * una pizca dentro del círculo: con el lápiz quieto, cada evento volvía a
 * «tocar» el extremo recién cortado y rehacía el trazo sin cambio visible,
 * repintando la página en cada fotograma.
 */
const CUT_MARGIN = 0.15;

/** Borrador de trazo completo: quita todo trazo que toque el círculo. */
export function eraseWholeStrokes(strokes: InkStroke[], x: number, y: number, radius: number): EraseResult {
  let next: InkStroke[] | null = null;
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (strokeHitTest(s, x, y, radius)) {
      if (!next) next = strokes.slice(0, i);
    } else if (next) {
      next.push(s);
    }
  }
  return next ? { strokes: next, changed: true } : { strokes, changed: false };
}

/**
 * Inserta puntos intermedios en los tramos más largos que `maxGap`. El
 * borrador ya no lo usa (corta en el punto exacto donde el tramo cruza el
 * círculo), pero se conserva para quien necesite muestrear un trazo.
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

/** Longitud de un tramo aplanado `[x, y, p, …]`. */
function runLength(run: number[]): number {
  let len = 0;
  for (let i = 3; i + 2 < run.length; i += 3) len += Math.hypot(run[i] - run[i - 3], run[i + 1] - run[i - 2]);
  return len;
}

/**
 * Borrador por área: quita del trazo lo que queda dentro del círculo y lo
 * divide en los tramos que quedan fuera. Cada tramo que cruza el borde del
 * círculo se corta justo en el cruce (con la presión interpolada), así que el
 * trazo no gana puntos al borrarlo: antes se densificaba entero en cada
 * pasada y una página con mucha tinta se volvía cada vez más lenta.
 *
 * Los restos de menos de medio punto de largo se descartan (serían una
 * mancha). Si el círculo no toca el trazo, devuelve el mismo objeto.
 */
export function splitStrokeByCircle(
  stroke: InkStroke,
  x: number,
  y: number,
  radius: number,
  newId: () => string
): InkStroke[] {
  if (!strokeHitTest(stroke, x, y, radius)) return [stroke];

  const reach = radius + stroke.size / 2 + CUT_MARGIN;
  const r2 = reach * reach;
  const p = stroke.points;
  const n = Math.floor(p.length / 3);
  const runs: number[][] = [];
  let current: number[] = [];

  const push = (px: number, py: number, pp: number) => current.push(round1(px), round1(py), round2(pp));
  const close = () => {
    if (current.length >= 6) runs.push(current);
    current = [];
  };
  const isInside = (i: number) => {
    const dx = p[i * 3] - x;
    const dy = p[i * 3 + 1] - y;
    return dx * dx + dy * dy <= r2;
  };

  let prevIn = isInside(0);
  if (!prevIn) push(p[0], p[1], p[2]);
  for (let i = 1; i < n; i++) {
    const ax = p[(i - 1) * 3];
    const ay = p[(i - 1) * 3 + 1];
    const ap = p[(i - 1) * 3 + 2];
    const bx = p[i * 3];
    const by = p[i * 3 + 1];
    const bp = p[i * 3 + 2];
    const curIn = isInside(i);

    // Cruces del tramo A→B con el círculo: |A + t·(B − A) − C|² = r².
    const dx = bx - ax;
    const dy = by - ay;
    const fx = ax - x;
    const fy = ay - y;
    const a = dx * dx + dy * dy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r2;
    const disc = b * b - 4 * a * c;
    const at = (t: number) => push(ax + dx * t, ay + dy * t, ap + (bp - ap) * t);

    if (a === 0 || disc <= 0) {
      // Punto repetido o tramo que no entra en el círculo.
      if (!curIn) push(bx, by, bp);
      else if (!prevIn) close();
    } else {
      const sq = Math.sqrt(disc);
      const t1 = Math.min(1, Math.max(0, (-b - sq) / (2 * a)));
      const t2 = Math.min(1, Math.max(0, (-b + sq) / (2 * a)));
      if (!prevIn && !curIn) {
        const raw1 = (-b - sq) / (2 * a);
        const raw2 = (-b + sq) / (2 * a);
        if (raw1 > 0 && raw2 < 1) {
          // El tramo atraviesa el círculo: sale por t1 y vuelve por t2.
          at(t1);
          close();
          at(t2);
        }
        push(bx, by, bp);
      } else if (!prevIn && curIn) {
        at(t1);
        close();
      } else if (prevIn && !curIn) {
        at(t2);
        push(bx, by, bp);
      }
      // Los dos dentro: el tramo entero está dentro (el círculo es convexo).
    }
    prevIn = curIn;
  }
  close();

  return runs
    .filter((run) => runLength(run) >= 0.5)
    .map((run, i) => ({ ...stroke, id: i === 0 ? stroke.id : newId(), points: run }));
}

export function eraseArea(
  strokes: InkStroke[],
  x: number,
  y: number,
  radius: number,
  newId: () => string
): EraseResult {
  let next: InkStroke[] | null = null;
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    const parts = splitStrokeByCircle(s, x, y, radius, newId);
    const same = parts.length === 1 && parts[0] === s;
    if (!same && !next) next = strokes.slice(0, i);
    if (next) next.push(...parts);
  }
  return next ? { strokes: next, changed: true } : { strokes, changed: false };
}
