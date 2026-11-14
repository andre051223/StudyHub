import type { InkStroke } from '../types';
import { flattenTriples, toTriples, type Triple } from './points';
import { distanceToSegment } from './geometry';

/**
 * Ramer–Douglas–Peucker sobre los puntos del trazo: quita los que no aportan
 * forma (a menos de `tolerance` unidades de la recta entre sus vecinos). Los
 * eventos agrupados del lápiz llegan a 240 Hz, así que un trazo normal pierde
 * más de la mitad de sus puntos sin cambio visible.
 *
 * La presión no entra en la distancia, pero sí se conserva en los puntos que
 * quedan. Si la presión cambia mucho en un tramo recto, se conserva igual un
 * punto intermedio para que el grosor no salte.
 */
export function simplifyTriples(points: Triple[], tolerance = 0.6, pressureTolerance = 0.15): Triple[] {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let maxDist = 0;
    let index = -1;
    const [ax, ay, ap] = points[first];
    const [bx, by, bp] = points[last];
    for (let i = first + 1; i < last; i++) {
      const [px, py, pp] = points[i];
      const d = distanceToSegment(px, py, ax, ay, bx, by);
      const t = (i - first) / (last - first);
      const pressureGap = Math.abs(pp - (ap + (bp - ap) * t));
      const score = pressureGap > pressureTolerance ? Math.max(d, tolerance + 1) : d;
      if (score > maxDist) {
        maxDist = score;
        index = i;
      }
    }
    if (index !== -1 && maxDist > tolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** Trazo listo para guardar: simplificado y redondeado. */
export function finalizeStroke(stroke: InkStroke, tolerance = 0.6): InkStroke {
  return { ...stroke, points: flattenTriples(simplifyTriples(toTriples(stroke.points), tolerance)) };
}
