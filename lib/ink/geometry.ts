import type { InkStroke } from '../types';
import { round1, flattenTriples, type Triple } from './points';

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const EMPTY_BOX: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

/** Caja delimitadora del trazo, ampliada con la mitad de su grosor. */
export function strokeBounds(stroke: Pick<InkStroke, 'points' | 'size'>): Box {
  const { points } = stroke;
  if (points.length < 3) return EMPTY_BOX;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 2 < points.length; i += 3) {
    const x = points[i];
    const y = points[i + 1];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const pad = stroke.size / 2;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function unionBoxes(boxes: Box[]): Box {
  return boxes.reduce(
    (acc, b) => ({
      minX: Math.min(acc.minX, b.minX),
      minY: Math.min(acc.minY, b.minY),
      maxX: Math.max(acc.maxX, b.maxX),
      maxY: Math.max(acc.maxY, b.maxY),
    }),
    EMPTY_BOX
  );
}

export function isEmptyBox(b: Box): boolean {
  return !(b.maxX >= b.minX && b.maxY >= b.minY);
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function pointInBox(x: number, y: number, b: Box): boolean {
  return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
}

/** Distancia de un punto a un segmento. */
export function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/**
 * Cajas de los trazos terminados. Los trazos son inmutables (mover, escalar o
 * borrar crea trazos nuevos), así que el objeto sirve de clave. El borrador
 * prueba todos los trazos de la página en cada evento del lápiz: sin la caché
 * recorría cada vez todos sus puntos solo para descartarlos.
 */
const boundsCache = new WeakMap<InkStroke, Box>();

export function cachedStrokeBounds(stroke: InkStroke): Box {
  let b = boundsCache.get(stroke);
  if (!b) {
    b = strokeBounds(stroke);
    boundsCache.set(stroke, b);
  }
  return b;
}

/** ¿Toca el círculo (x, y, radius) el trazo? Cuenta el grosor del trazo. */
export function strokeHitTest(stroke: InkStroke, x: number, y: number, radius: number): boolean {
  const reach = radius + stroke.size / 2;
  const b = cachedStrokeBounds(stroke);
  if (isEmptyBox(b)) return false;
  if (x < b.minX - radius || x > b.maxX + radius || y < b.minY - radius || y > b.maxY + radius) return false;

  const p = stroke.points;
  if (p.length < 6) return Math.hypot(p[0] - x, p[1] - y) <= reach;
  for (let i = 0; i + 5 < p.length; i += 3) {
    if (distanceToSegment(x, y, p[i], p[i + 1], p[i + 3], p[i + 4]) <= reach) return true;
  }
  return false;
}

/** Punto en polígono (aplanado `[x, y, x, y, …]`) por paridad de cruces. */
export function pointInPolygon(x: number, y: number, polygon: number[]): boolean {
  let inside = false;
  const n = polygon.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i * 2];
    const yi = polygon[i * 2 + 1];
    const xj = polygon[j * 2];
    const yj = polygon[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Un trazo queda dentro del lazo si lo está al menos el 60 % de sus puntos:
 * exigir el 100 % hace imposible seleccionar un trazo que roza el borde.
 */
export function strokeInLasso(stroke: InkStroke, polygon: number[]): boolean {
  if (polygon.length < 6) return false;
  const p = stroke.points;
  const total = Math.floor(p.length / 3);
  if (total === 0) return false;
  let inside = 0;
  for (let i = 0; i + 2 < p.length; i += 3) if (pointInPolygon(p[i], p[i + 1], polygon)) inside += 1;
  return inside / total >= 0.6;
}

export interface StrokeTransform {
  dx?: number;
  dy?: number;
  /** Escala uniforme alrededor de (originX, originY). */
  scale?: number;
  originX?: number;
  originY?: number;
}

/** Mueve y escala un trazo. El grosor escala con él. */
export function transformStroke(stroke: InkStroke, t: StrokeTransform): InkStroke {
  const s = t.scale ?? 1;
  const ox = t.originX ?? 0;
  const oy = t.originY ?? 0;
  const dx = t.dx ?? 0;
  const dy = t.dy ?? 0;
  const points: number[] = new Array(stroke.points.length);
  for (let i = 0; i + 2 < stroke.points.length; i += 3) {
    points[i] = round1(ox + (stroke.points[i] - ox) * s + dx);
    points[i + 1] = round1(oy + (stroke.points[i + 1] - oy) * s + dy);
    points[i + 2] = stroke.points[i + 2];
  }
  return { ...stroke, points, size: round1(Math.max(0.5, stroke.size * s)) };
}

/**
 * Regla: el trazo se vuelve una recta del punto inicial al actual, y si su
 * ángulo queda a menos de `toleranceDeg` de un múltiplo de `stepDeg`, se
 * ajusta a él (horizontales y verticales exactas sin pulso perfecto).
 */
export function snapLine(
  start: Triple,
  end: Triple,
  stepDeg = 15,
  toleranceDeg = 4
): Triple {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (length === 0) return end;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const snapped = Math.round(angle / stepDeg) * stepDeg;
  if (Math.abs(snapped - angle) > toleranceDeg) return end;
  const rad = (snapped * Math.PI) / 180;
  return [start[0] + Math.cos(rad) * length, start[1] + Math.sin(rad) * length, end[2]];
}

/** Recta de la regla como trazo de puntos intermedios (cada ~4 unidades). */
export function straightPoints(start: Triple, end: Triple): number[] {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const steps = Math.max(1, Math.ceil(length / 4));
  const triples: Triple[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    triples.push([
      start[0] + (end[0] - start[0]) * t,
      start[1] + (end[1] - start[1]) * t,
      start[2] + (end[2] - start[2]) * t,
    ]);
  }
  return flattenTriples(triples);
}

