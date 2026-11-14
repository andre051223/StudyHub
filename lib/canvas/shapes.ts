import type { LineStyle, ShapeKind } from '../types';

/**
 * Trazado SVG de cada forma dentro de su caja (0, 0)–(w, h), sin rotar: la
 * rotación la aplica el contenedor. Funciones puras; se prueban en
 * `canvas.test.ts`.
 */

const r1 = (n: number) => Math.round(n * 10) / 10;

function polygon(points: [number, number][]): string {
  return `M${points.map(([x, y]) => `${r1(x)} ${r1(y)}`).join(' L')} Z`;
}

/** Estrella de cinco puntas inscrita en la caja. */
function starPoints(w: number, h: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 0.5 : 0.2;
    pts.push([w / 2 + Math.cos(angle) * w * r, h * 0.53 + Math.sin(angle) * h * r * 1.06]);
  }
  return pts;
}

/** Alto del cuerpo de la llamada; el resto es la cola. */
export const CALLOUT_BODY = 0.78;

export function shapePath(kind: ShapeKind, w: number, h: number): string {
  switch (kind) {
    case 'line':
    case 'arrow':
      return `M0 ${r1(h / 2)} L${r1(w)} ${r1(h / 2)}`;
    case 'rect':
      return polygon([[0, 0], [w, 0], [w, h], [0, h]]);
    case 'rounded-rect': {
      const r = Math.min(w, h) * 0.18;
      return `M${r1(r)} 0 H${r1(w - r)} A${r1(r)} ${r1(r)} 0 0 1 ${r1(w)} ${r1(r)} V${r1(h - r)} A${r1(r)} ${r1(r)} 0 0 1 ${r1(w - r)} ${r1(h)} H${r1(r)} A${r1(r)} ${r1(r)} 0 0 1 0 ${r1(h - r)} V${r1(r)} A${r1(r)} ${r1(r)} 0 0 1 ${r1(r)} 0 Z`;
    }
    case 'ellipse': {
      const rx = w / 2;
      const ry = h / 2;
      return `M0 ${r1(ry)} A${r1(rx)} ${r1(ry)} 0 1 0 ${r1(w)} ${r1(ry)} A${r1(rx)} ${r1(ry)} 0 1 0 0 ${r1(ry)} Z`;
    }
    case 'triangle':
      return polygon([[w / 2, 0], [w, h], [0, h]]);
    case 'diamond':
      return polygon([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    case 'star':
      return polygon(starPoints(w, h));
    case 'callout': {
      const b = h * CALLOUT_BODY;
      const r = Math.min(w, b) * 0.14;
      return `M${r1(r)} 0 H${r1(w - r)} A${r1(r)} ${r1(r)} 0 0 1 ${r1(w)} ${r1(r)} V${r1(b - r)} A${r1(r)} ${r1(r)} 0 0 1 ${r1(w - r)} ${r1(b)} H${r1(w * 0.36)} L${r1(w * 0.14)} ${r1(h)} L${r1(w * 0.22)} ${r1(b)} H${r1(r)} A${r1(r)} ${r1(r)} 0 0 1 0 ${r1(b - r)} V${r1(r)} A${r1(r)} ${r1(r)} 0 0 1 ${r1(r)} 0 Z`;
    }
  }
}

/**
 * Contorno de la forma como polígono cerrado dentro de su caja, sin rotar.
 * Lo usa el borrador para saber si toca la forma: las curvas (elipse,
 * esquinas redondeadas) se aproximan con segmentos, de sobra para un círculo
 * de borrador. Las líneas devuelven sus dos extremos (abierto).
 */
export function shapeOutline(kind: ShapeKind, w: number, h: number): [number, number][] {
  switch (kind) {
    case 'line':
    case 'arrow':
      return [[0, h / 2], [w, h / 2]];
    case 'ellipse': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        pts.push([w / 2 + Math.cos(a) * (w / 2), h / 2 + Math.sin(a) * (h / 2)]);
      }
      return pts;
    }
    case 'triangle':
      return [[w / 2, 0], [w, h], [0, h]];
    case 'diamond':
      return [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]];
    case 'star':
      return starPoints(w, h);
    case 'callout': {
      const b = h * CALLOUT_BODY;
      return [[0, 0], [w, 0], [w, b], [w * 0.36, b], [w * 0.14, h], [w * 0.22, b], [0, b]];
    }
    default:
      return [[0, 0], [w, 0], [w, h], [0, h]];
  }
}

/** Punta de flecha (triángulo relleno) al final de una línea de longitud w. */
export function arrowHeadPath(w: number, h: number, strokeWidth: number): string {
  const size = Math.max(10, strokeWidth * 4);
  const y = h / 2;
  return polygon([[w, y], [w - size, y - size * 0.55], [w - size, y + size * 0.55]]);
}

/** Longitud que la punta le quita a la línea, para que no asome por delante. */
export function arrowInset(strokeWidth: number): number {
  return Math.max(10, strokeWidth * 4) * 0.8;
}

/** `stroke-dasharray` del estilo de línea, proporcional al grosor. */
export function dashArray(style: LineStyle, strokeWidth: number): string | undefined {
  const w = Math.max(1, strokeWidth);
  if (style === 'dashed') return `${r1(w * 4)} ${r1(w * 3)}`;
  if (style === 'dotted') return `0 ${r1(w * 2)}`;
  return undefined;
}

/**
 * Zona donde va el texto interior, dentro de la caja (x, y, ancho, alto).
 * En formas con picos (triángulo, rombo, estrella) se encoge para que el
 * texto no se salga de los lados inclinados.
 */
export function textArea(kind: ShapeKind, w: number, h: number): { x: number; y: number; width: number; height: number } {
  switch (kind) {
    case 'triangle':
      return { x: w * 0.25, y: h * 0.45, width: w * 0.5, height: h * 0.5 };
    case 'diamond':
      return { x: w * 0.25, y: h * 0.25, width: w * 0.5, height: h * 0.5 };
    case 'star':
      return { x: w * 0.3, y: h * 0.38, width: w * 0.4, height: h * 0.32 };
    case 'ellipse':
      return { x: w * 0.15, y: h * 0.15, width: w * 0.7, height: h * 0.7 };
    case 'callout':
      return { x: w * 0.06, y: h * 0.04, width: w * 0.88, height: h * CALLOUT_BODY - h * 0.08 };
    default:
      return { x: w * 0.06, y: h * 0.06, width: w * 0.88, height: h * 0.88 };
  }
}
