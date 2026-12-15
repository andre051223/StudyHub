import type { CanvasObject } from '../types';
import type { Box } from '../ink/geometry';
import { distanceToSegment, pointInPolygon } from '../ink/geometry';
import { round1 } from '../ink/points';
import { MIN_OBJECT_SIZE, isLine } from './objects';
import { shapeOutline } from './shapes';

/**
 * Geometría de los objetos de la página: rotación alrededor del centro,
 * redimensionado desde los controladores, extremos de las líneas y cajas
 * delimitadoras. Funciones puras; se prueban en `canvas.test.ts`.
 *
 * Un objeto es una caja sin rotar (x, y, width, height) girada `rotation`
 * grados en sentido horario alrededor de su centro.
 */

export interface Point {
  x: number;
  y: number;
}

/** Controladores de redimensionado: esquinas y lados. */
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLE_SIGNS: Record<Handle, [number, number]> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
};

const RAD = Math.PI / 180;

export function objectCenter(o: Pick<CanvasObject, 'x' | 'y' | 'width' | 'height'>): Point {
  return { x: o.x + o.width / 2, y: o.y + o.height / 2 };
}

/** Gira `p` alrededor de `c` `deg` grados (horario, con y hacia abajo). */
export function rotatePoint(p: Point, c: Point, deg: number): Point {
  if (!deg) return { x: p.x, y: p.y };
  const cos = Math.cos(deg * RAD);
  const sin = Math.sin(deg * RAD);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/** Ángulo en (−180, 180]. */
export function normalizeRotation(deg: number): number {
  let r = deg % 360;
  if (r > 180) r -= 360;
  if (r <= -180) r += 360;
  return Math.round(r * 10) / 10;
}

/** Las cuatro esquinas en coordenadas de la página (nw, ne, se, sw). */
export function objectCorners(o: CanvasObject): Point[] {
  const c = objectCenter(o);
  return [
    { x: o.x, y: o.y },
    { x: o.x + o.width, y: o.y },
    { x: o.x + o.width, y: o.y + o.height },
    { x: o.x, y: o.y + o.height },
  ].map((p) => rotatePoint(p, c, o.rotation));
}

/** Extremos de una línea o flecha (inicio, fin). */
export function lineEndpoints(o: CanvasObject): [Point, Point] {
  const c = objectCenter(o);
  return [rotatePoint({ x: o.x, y: c.y }, c, o.rotation), rotatePoint({ x: o.x + o.width, y: c.y }, c, o.rotation)];
}

/** Caja de una línea a partir de sus dos extremos. */
export function lineFromEndpoints(a: Point, b: Point) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  return {
    x: round1(cx - length / 2),
    y: round1(cy),
    width: round1(length),
    height: 0,
    rotation: normalizeRotation((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI),
  };
}

/** Caja delimitadora alineada a los ejes del objeto ya girado. */
export function objectBounds(o: CanvasObject): Box {
  const pts = isLine(o) ? lineEndpoints(o) : objectCorners(o);
  const pad = o.type === 'shape' ? o.data.strokeWidth / 2 : 0;
  return {
    minX: Math.min(...pts.map((p) => p.x)) - pad,
    minY: Math.min(...pts.map((p) => p.y)) - pad,
    maxX: Math.max(...pts.map((p) => p.x)) + pad,
    maxY: Math.max(...pts.map((p) => p.y)) + pad,
  };
}

/**
 * Nueva caja al arrastrar un controlador hasta `pointer`. El lado o la
 * esquina opuesta queda fija en la página aunque el objeto esté girado.
 * Con `keepAspect` (esquinas con Mayús, o gráficas circulares) conserva la
 * proporción.
 */
export function resizeObject(
  o: CanvasObject,
  handle: Handle,
  pointer: Point,
  keepAspect = false,
  min = MIN_OBJECT_SIZE
): Pick<CanvasObject, 'x' | 'y' | 'width' | 'height'> {
  const [hx, hy] = HANDLE_SIGNS[handle];
  const c = objectCenter(o);
  const anchor = rotatePoint({ x: c.x - (hx * o.width) / 2, y: c.y - (hy * o.height) / 2 }, c, o.rotation);
  // Puntero en el marco del objeto (sin girar), relativo al ancla.
  const local = rotatePoint(pointer, anchor, -o.rotation);
  const dx = local.x - anchor.x;
  const dy = local.y - anchor.y;
  let width = hx !== 0 ? Math.max(min, hx * dx) : o.width;
  let height = hy !== 0 ? Math.max(min, hy * dy) : o.height;
  if (keepAspect && hx !== 0 && hy !== 0 && o.width > 0 && o.height > 0) {
    const s = Math.max(width / o.width, height / o.height);
    width = Math.max(min, o.width * s);
    height = Math.max(min, o.height * s);
  }
  const center = rotatePoint({ x: anchor.x + (hx * width) / 2, y: anchor.y + (hy * height) / 2 }, anchor, o.rotation);
  return { x: round1(center.x - width / 2), y: round1(center.y - height / 2), width: round1(width), height: round1(height) };
}

/**
 * Rotación al arrastrar el controlador que está sobre el lado superior. Con
 * `snap` va de 15 en 15 grados; sin él, se imanta a 0/90/180/270 a menos de
 * 3 grados.
 */
export function rotationToward(o: CanvasObject, pointer: Point, snap = false): number {
  const c = objectCenter(o);
  const deg = (Math.atan2(pointer.y - c.y, pointer.x - c.x) * 180) / Math.PI + 90;
  if (snap) return normalizeRotation(Math.round(deg / 15) * 15);
  const right = Math.round(deg / 90) * 90;
  return normalizeRotation(Math.abs(deg - right) < 3 ? right : deg);
}

export function translateObject<T extends CanvasObject>(o: T, dx: number, dy: number): T {
  return { ...o, x: round1(o.x + dx), y: round1(o.y + dy) };
}

/**
 * Escala uniforme alrededor de (ox, oy), como el lazo hace con la tinta. El
 * grosor de borde de las formas escala con ellas, igual que el de los trazos.
 */
export function scaleObject<T extends CanvasObject>(o: T, s: number, ox: number, oy: number): T {
  const c = objectCenter(o);
  const nc = { x: ox + (c.x - ox) * s, y: oy + (c.y - oy) * s };
  const width = o.width * s;
  const height = o.height * s;
  const next = { ...o, x: round1(nc.x - width / 2), y: round1(nc.y - height / 2), width: round1(width), height: round1(height) };
  if (next.type === 'shape') {
    return { ...next, data: { ...next.data, strokeWidth: round1(Math.min(24, Math.max(0.5, next.data.strokeWidth * s))) } } as T;
  }
  return next;
}

/**
 * ¿Toca el círculo del borrador (x, y, radius) la forma? Solo las formas se
 * borran con el borrador; gráficas y planos cartesianos no (se eliminan desde
 * su pestaña o con el lazo), para no perder datos por rozarlos.
 *
 * Cuenta el contorno con su grosor. El interior solo cuenta si la forma
 * tiene relleno: así borrar la tinta escrita dentro de un recuadro no se
 * lleva el recuadro.
 */
export function objectHitTest(o: CanvasObject, x: number, y: number, radius: number): boolean {
  if (o.type !== 'shape') return false;
  const b = objectBounds(o);
  if (x < b.minX - radius || x > b.maxX + radius || y < b.minY - radius || y > b.maxY + radius) return false;

  // Punto del borrador en el sistema local de la forma (caja sin rotar).
  const local = rotatePoint({ x, y }, objectCenter(o), -o.rotation);
  const lx = local.x - o.x;
  const ly = local.y - o.y;
  const outline = shapeOutline(o.data.kind, o.width, o.height);
  const reach = radius + o.data.strokeWidth / 2;
  const closed = outline.length > 2;
  const segments = closed ? outline.length : outline.length - 1;
  for (let i = 0; i < segments; i++) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[(i + 1) % outline.length];
    if (distanceToSegment(lx, ly, ax, ay, bx, by) <= reach) return true;
  }
  return closed && o.data.fill !== null && pointInPolygon(lx, ly, outline.flat());
}

/** Quita las formas que toca el borrador. Si no toca ninguna, devuelve la misma lista. */
export function eraseObjects(objects: CanvasObject[], x: number, y: number, radius: number): { objects: CanvasObject[]; changed: boolean } {
  const next = objects.filter((o) => !objectHitTest(o, x, y, radius));
  return next.length === objects.length ? { objects, changed: false } : { objects: next, changed: true };
}

/** Punto dentro de la caja del objeto, con su rotación y un margen. */
function inObjectBox(o: CanvasObject, x: number, y: number, margin: number): boolean {
  const p = rotatePoint({ x, y }, objectCenter(o), -o.rotation);
  return p.x >= o.x - margin && p.x <= o.x + o.width + margin && p.y >= o.y - margin && p.y <= o.y + o.height + margin;
}

/** Punto dentro del contorno de una forma cerrada, tenga relleno o no. */
function inShape(o: CanvasObject, x: number, y: number): boolean {
  if (o.type !== 'shape') return false;
  const outline = shapeOutline(o.data.kind, o.width, o.height);
  if (outline.length <= 2) return false;
  const p = rotatePoint({ x, y }, objectCenter(o), -o.rotation);
  return pointInPolygon(p.x - o.x, p.y - o.y, outline.flat());
}

/**
 * Objeto que se selecciona al tocar (x, y) en «Solo dibujo». Manda el de más
 * arriba cuyo borde, relleno, texto o caja (gráficas e imágenes) se toca. Si
 * no hay ninguno, vale el interior de una forma sin relleno —acertar con el
 * dedo a un borde de 2 px es difícil—: la más pequeña, para que un recuadro
 * grande no tape a los que contiene.
 */
export function objectAtPoint(objects: CanvasObject[], x: number, y: number, radius: number): CanvasObject | null {
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i];
    if (o.type !== 'shape') {
      if (inObjectBox(o, x, y, 0)) return o;
    } else if (objectHitTest(o, x, y, radius) || (o.data.text !== '' && inShape(o, x, y))) return o;
  }
  let best: CanvasObject | null = null;
  for (const o of objects) {
    if (inShape(o, x, y) && (!best || o.width * o.height <= best.width * best.height)) best = o;
  }
  return best;
}

/** El lazo selecciona un objeto si encierra su centro. */
export function objectInLasso(o: CanvasObject, polygon: number[]): boolean {
  if (polygon.length < 6) return false;
  const c = objectCenter(o);
  return pointInPolygon(c.x, c.y, polygon);
}
