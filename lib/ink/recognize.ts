import { toTriples, type Triple } from './points';
import { simplifyTriples } from './simplify';
import { distanceToSegment } from './geometry';

/**
 * Conversión de un trazo a mano alzada en la forma limpia más cercana (línea,
 * rectángulo, elipse o triángulo), al mantener el lápiz quieto al terminar.
 * Heurística pura y determinista; se prueba en `canvas.test.ts`.
 *
 * 1. Recta: el trazo casi no se desvía de la cuerda entre sus extremos.
 * 2. Figura cerrada: los extremos quedan cerca en proporción al tamaño.
 * 3. Se simplifica el contorno (Ramer–Douglas–Peucker con tolerancia relativa)
 *    y se cuentan las esquinas: 3 = triángulo, 4 = rectángulo.
 * 4. Si no hay esquinas claras y el radio normalizado es casi constante,
 *    elipse.
 */

export type RecognizedKind = 'line' | 'rect' | 'ellipse' | 'triangle';

export interface RecognizedShape {
  kind: RecognizedKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /** Solo en líneas: extremos. */
  from?: { x: number; y: number };
  to?: { x: number; y: number };
}

const MIN_SIZE = 24;

function bbox(pts: Triple[]) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

function pathLength(pts: Triple[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return len;
}

/** Ángulo interior en el vértice b (grados). */
function angleAt(a: Triple, b: Triple, c: Triple): number {
  const v1x = a[0] - b[0];
  const v1y = a[1] - b[1];
  const v2x = c[0] - b[0];
  const v2y = c[1] - b[1];
  const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Esquinas del contorno cerrado, sin vértices casi alineados ni pegados. */
function corners(pts: Triple[], diag: number): Triple[] {
  const closed = [...pts, pts[0]];
  let v = simplifyTriples(closed, diag * 0.07, 10).slice(0, -1);
  // Vértices muy juntos (el cierre del trazo suele dejar dos) se funden.
  v = v.filter((p, i) => {
    const next = v[(i + 1) % v.length];
    return v.length <= 3 || Math.hypot(p[0] - next[0], p[1] - next[1]) > diag * 0.12;
  });
  // Un vértice casi llano (más de 155°) no es esquina.
  let changed = true;
  while (changed && v.length > 3) {
    changed = false;
    for (let i = 0; i < v.length; i++) {
      const a = v[(i - 1 + v.length) % v.length];
      const c = v[(i + 1) % v.length];
      if (angleAt(a, v[i], c) > 155) {
        v = v.filter((_, j) => j !== i);
        changed = true;
        break;
      }
    }
  }
  return v;
}

export function recognizeShape(points: number[]): RecognizedShape | null {
  const pts = toTriples(points);
  if (pts.length < 5) return null;
  const box = bbox(pts);
  const diag = Math.hypot(box.width, box.height);
  if (diag < MIN_SIZE) return null;

  const first = pts[0];
  const last = pts[pts.length - 1];
  const chord = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const length = pathLength(pts);

  // 1. Recta: ningún punto se aparta de la cuerda más del 6 % de su longitud,
  // y el trazo no vuelve sobre sí mismo (longitud parecida a la cuerda). Se
  // mide la desviación, no solo la longitud: el temblor fino del pulso alarga
  // el camino sin alejarlo de la recta.
  const maxDev = pts.reduce((m, [x, y]) => Math.max(m, distanceToSegment(x, y, first[0], first[1], last[0], last[1])), 0);
  if (chord > MIN_SIZE && maxDev < chord * 0.06 && length < chord * 1.6) {
    return {
      kind: 'line',
      ...box,
      rotation: 0,
      from: { x: first[0], y: first[1] },
      to: { x: last[0], y: last[1] },
    };
  }

  // 2. Solo se convierten figuras cerradas.
  if (chord > diag * 0.3) return null;

  // Distancia al centro normalizada por los semiejes: casi constante en una
  // elipse (desviación < 0,07); en un rectángulo va de 1 a 1,41 (≈ 0,12).
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const rx = Math.max(1, box.width / 2);
  const ry = Math.max(1, box.height / 2);
  const radii = pts.map(([x, y]) => Math.hypot((x - cx) / rx, (y - cy) / ry));
  const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
  const std = Math.sqrt(radii.reduce((a, r) => a + (r - mean) ** 2, 0) / radii.length);

  if (std < 0.07) return { kind: 'ellipse', ...box, rotation: 0 };

  const v = corners(pts, diag);

  if (v.length === 3) {
    // El triángulo de las formas tiene el vértice arriba; si el trazo lo
    // tiene abajo (dos vértices arriba), se gira 180°.
    const top = v.filter((p) => p[1] < box.y + box.height * 0.3).length;
    return { kind: 'triangle', ...box, rotation: top >= 2 ? 180 : 0 };
  }

  if (v.length === 4) {
    // Rectángulo girado: se endereza por el ángulo del primer lado.
    const angle = (Math.atan2(v[1][1] - v[0][1], v[1][0] - v[0][0]) * 180) / Math.PI;
    let tilt = ((angle % 90) + 90) % 90;
    if (tilt > 45) tilt -= 90;
    if (Math.abs(tilt) <= 12) return { kind: 'rect', ...box, rotation: 0 };
    const rad = (-tilt * Math.PI) / 180;
    const straight = pts.map(
      ([x, y, p]) => [cx + (x - cx) * Math.cos(rad) - (y - cy) * Math.sin(rad), cy + (x - cx) * Math.sin(rad) + (y - cy) * Math.cos(rad), p] as Triple
    );
    const b = bbox(straight);
    return { kind: 'rect', ...b, rotation: Math.round(tilt) };
  }

  // 4. Elipse dibujada con menos pulso.
  if (v.length >= 5 && std < 0.14) return { kind: 'ellipse', ...box, rotation: 0 };

  return null;
}
