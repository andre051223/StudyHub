import type { Triple } from './points';

/** Ángulo de la plumilla: −45°, como una pluma de punta ancha sostenida a la derecha. */
export const NIB_ANGLE = -Math.PI / 4;

/**
 * Contorno de un trazo de pluma caligráfica: el barrido de una plumilla recta
 * de ancho `size` y orientación fija. El grosor visible sale solo del ángulo
 * del trazo: máximo en perpendicular a la plumilla y casi nulo en paralelo,
 * como con una pluma real. La presión modula ligeramente el ancho.
 *
 * Devuelve un polígono `[x, y][]`: lado izquierdo de ida y derecho de vuelta.
 */
export function calligraphyOutline(points: Triple[], size: number, nibAngle = NIB_ANGLE): [number, number][] {
  if (points.length === 0) return [];
  const nx = Math.cos(nibAngle);
  const ny = Math.sin(nibAngle);
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (const [x, y, p] of points) {
    const half = (size / 2) * (0.7 + 0.3 * p);
    left.push([x + nx * half, y + ny * half]);
    right.push([x - nx * half, y - ny * half]);
  }
  // Un solo punto: la plumilla deja un trazo mínimo para que se vea algo.
  if (points.length === 1) {
    const [x, y] = points[0];
    return [left[0], [left[0][0] + 1, left[0][1] + 1], [x - nx * (size / 2) + 1, y - ny * (size / 2) + 1], right[0]];
  }
  return [...left, ...right.reverse()];
}
