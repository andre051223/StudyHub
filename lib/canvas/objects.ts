import type {
  CanvasObject,
  CartesianData,
  ChartData,
  ChartType,
  ImageData,
  LineStyle,
  ShapeData,
  ShapeKind,
} from '../types';
import { newInkId } from '../ink/ids';

/**
 * Objetos de la página (formas, gráficas e imágenes): valores por defecto,
 * validación de lo que llega de la base y texto para la búsqueda.
 * Funciones puras; se prueban en `canvas.test.ts`.
 */

export const SHAPE_KINDS: ShapeKind[] = ['line', 'arrow', 'rect', 'rounded-rect', 'ellipse', 'triangle', 'diamond', 'star', 'callout'];

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  line: 'Línea',
  arrow: 'Flecha',
  rect: 'Rectángulo',
  'rounded-rect': 'Rectángulo redondeado',
  ellipse: 'Elipse',
  triangle: 'Triángulo',
  diamond: 'Rombo',
  star: 'Estrella',
  callout: 'Llamada de texto',
};

export const LINE_STYLES: LineStyle[] = ['solid', 'dashed', 'dotted'];
export const LINE_STYLE_LABELS: Record<LineStyle, string> = { solid: 'Continua', dashed: 'Discontinua', dotted: 'Punteada' };

export const CHART_TYPES: ChartType[] = ['bar', 'line', 'pie'];
export const CHART_LABELS: Record<ChartType, string> = { bar: 'Barras', line: 'Líneas', pie: 'Circular' };

export const MAX_CHART_ROWS = 12;
export const MAX_CHART_SERIES = 3;
export const MAX_FUNCTIONS = 4;
export const MIN_OBJECT_SIZE = 16;
export const MIN_STROKE_WIDTH = 0.5;
export const MAX_STROKE_WIDTH = 24;
export const MAX_SHAPE_TEXT = 500;
export const MAX_LABEL = 40;

/** Colores por defecto de las series y de las porciones de la circular. */
export const CHART_COLORS = ['#67b31f', '#2563eb', '#f97316', '#9333ea', '#dc2626', '#14b8a6', '#facc15', '#db2777', '#4b5563', '#0ea5e9', '#92400e', '#16a34a'];

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isLineKind(kind: ShapeKind): boolean {
  return kind === 'line' || kind === 'arrow';
}

export function isLine(o: CanvasObject): boolean {
  return o.type === 'shape' && isLineKind(o.data.kind);
}

// ── Valores por defecto ────────────────────────────────────────

export function defaultShapeData(kind: ShapeKind, stroke = '#1a1a1a'): ShapeData {
  return { kind, stroke, fill: null, strokeWidth: 2, lineStyle: 'solid', text: '', textColor: stroke };
}

export function createShape(
  kind: ShapeKind,
  box: { x: number; y: number; width: number; height: number; rotation?: number },
  style: Partial<ShapeData> = {}
): CanvasObject {
  return {
    id: newInkId(),
    type: 'shape',
    x: box.x,
    y: box.y,
    width: box.width,
    height: isLineKind(kind) ? 0 : box.height,
    rotation: box.rotation ?? 0,
    // El texto nace del color del borde, salvo que el estilo traiga el suyo.
    data: { ...defaultShapeData(kind, style.stroke), ...style, kind },
  };
}

export function defaultChartData(): ChartData {
  return {
    chartType: 'bar',
    title: 'Gráfica',
    series: [{ name: 'Serie 1', color: CHART_COLORS[0] }],
    rows: [
      { label: 'A', values: [4] },
      { label: 'B', values: [7] },
      { label: 'C', values: [3] },
      { label: 'D', values: [6] },
    ],
    showLegend: true,
  };
}

export function defaultCartesianData(withFunction = false): CartesianData {
  return {
    xMin: -10,
    xMax: 10,
    yMin: -10,
    yMax: 10,
    xStep: 1,
    yStep: 1,
    showGrid: true,
    functions: withFunction ? [{ expression: 'x^2/4 - 3', color: '#2563eb' }] : [],
  };
}

export function createChart(center: { x: number; y: number }): CanvasObject {
  const width = 480;
  const height = 320;
  return { id: newInkId(), type: 'chart', x: center.x - width / 2, y: center.y - height / 2, width, height, rotation: 0, data: defaultChartData() };
}

export function createCartesian(center: { x: number; y: number }, withFunction = false): CanvasObject {
  const size = 400;
  return {
    id: newInkId(),
    type: 'cartesian',
    x: center.x - size / 2,
    y: center.y - size / 2,
    width: size,
    height: size,
    rotation: 0,
    data: defaultCartesianData(withFunction),
  };
}

/** Lado mayor con el que entra una imagen nueva (unidades lógicas; la columna del texto mide 960). */
export const IMAGE_MAX_INSERT = 480;
/** Hasta aquí se guarda una imagen incrustada (`data:`) cuando no se pudo subir. */
export const MAX_IMAGE_DATA_URL = 1_500_000;
const MAX_IMAGE_URL = 4096;
const MAX_IMAGE_ALT = 200;
const IMAGE_DATA_URL = /^data:image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml);base64,[a-z0-9+/=\s]+$/i;

/** Fuente de imagen aceptable: http(s) o `data:image/…;base64`. Nunca `javascript:` ni `blob:`. */
export function isValidImageSrc(src: unknown): src is string {
  if (typeof src !== 'string' || !src) return false;
  if (src.startsWith('data:')) return src.length <= MAX_IMAGE_DATA_URL && IMAGE_DATA_URL.test(src);
  if (src.length > MAX_IMAGE_URL) return false;
  try {
    const url = new URL(src);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Caja de una imagen nueva centrada en `center`: conserva su proporción y
 * cabe en `max` (las pequeñas entran a su tamaño real).
 */
export function imageBox(center: { x: number; y: number }, naturalWidth: number, naturalHeight: number, max = IMAGE_MAX_INSERT) {
  const w0 = naturalWidth > 0 ? naturalWidth : max;
  const h0 = naturalHeight > 0 ? naturalHeight : max * 0.75;
  const k = Math.min(1, max / Math.max(w0, h0));
  const width = Math.max(MIN_OBJECT_SIZE, Math.round(w0 * k));
  const height = Math.max(MIN_OBJECT_SIZE, Math.round(h0 * k));
  return { x: Math.round(center.x - width / 2), y: Math.round(center.y - height / 2), width, height };
}

export function createImage(
  src: string,
  center: { x: number; y: number },
  natural: { width: number; height: number },
  alt = ''
): CanvasObject {
  const data: ImageData = { src, alt: alt.slice(0, MAX_IMAGE_ALT), naturalWidth: natural.width, naturalHeight: natural.height };
  return { id: newInkId(), type: 'image', rotation: 0, ...imageBox(center, natural.width, natural.height), data };
}

// ── Validación ─────────────────────────────────────────────────

function num(v: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

function str(v: unknown, max: number, fallback = ''): string {
  return typeof v === 'string' ? v.slice(0, max) : fallback;
}

function hex(v: unknown, fallback: string): string {
  return typeof v === 'string' && HEX.test(v) ? v : fallback;
}

function normalizeShapeData(raw: Record<string, unknown>): ShapeData | null {
  if (!SHAPE_KINDS.includes(raw.kind as ShapeKind)) return null;
  const stroke = hex(raw.stroke, '#1a1a1a');
  return {
    kind: raw.kind as ShapeKind,
    stroke,
    fill: raw.fill === null ? null : typeof raw.fill === 'string' && HEX.test(raw.fill) ? raw.fill : null,
    strokeWidth: num(raw.strokeWidth, 2, MIN_STROKE_WIDTH, MAX_STROKE_WIDTH),
    lineStyle: LINE_STYLES.includes(raw.lineStyle as LineStyle) ? (raw.lineStyle as LineStyle) : 'solid',
    text: str(raw.text, MAX_SHAPE_TEXT),
    textColor: hex(raw.textColor, stroke),
  };
}

function normalizeChartData(raw: Record<string, unknown>): ChartData {
  const base = defaultChartData();
  const series = Array.isArray(raw.series)
    ? raw.series
        .slice(0, MAX_CHART_SERIES)
        .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
        .map((s, i) => ({ name: str(s.name, MAX_LABEL, `Serie ${i + 1}`), color: hex(s.color, CHART_COLORS[i % CHART_COLORS.length]) }))
    : base.series;
  const seriesCount = Math.max(1, series.length);
  const rows = Array.isArray(raw.rows)
    ? raw.rows
        .slice(0, MAX_CHART_ROWS)
        .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
        .map((r) => ({
          label: str(r.label, MAX_LABEL),
          values: Array.from({ length: seriesCount }, (_, i) => num(Array.isArray(r.values) ? r.values[i] : undefined, 0, -1e9, 1e9)),
        }))
    : base.rows;
  return {
    chartType: CHART_TYPES.includes(raw.chartType as ChartType) ? (raw.chartType as ChartType) : 'bar',
    title: str(raw.title, 80),
    series: series.length > 0 ? series : base.series,
    rows,
    showLegend: typeof raw.showLegend === 'boolean' ? raw.showLegend : true,
  };
}

/**
 * Rangos del plano: mínimo < máximo y una cuadrícula que no pase de 100
 * divisiones por eje (si no, el SVG tendría miles de líneas).
 */
export function normalizeCartesianData(raw: Record<string, unknown>): CartesianData {
  const base = defaultCartesianData();
  let xMin = num(raw.xMin, base.xMin, -1e6, 1e6);
  let xMax = num(raw.xMax, base.xMax, -1e6, 1e6);
  let yMin = num(raw.yMin, base.yMin, -1e6, 1e6);
  let yMax = num(raw.yMax, base.yMax, -1e6, 1e6);
  if (xMax <= xMin) [xMin, xMax] = [base.xMin, base.xMax];
  if (yMax <= yMin) [yMin, yMax] = [base.yMin, base.yMax];
  const step = (v: unknown, span: number) => Math.max(span / 100, num(v, Math.max(span / 20, 1e-6), 1e-6, span));
  return {
    xMin,
    xMax,
    yMin,
    yMax,
    xStep: step(raw.xStep, xMax - xMin),
    yStep: step(raw.yStep, yMax - yMin),
    showGrid: typeof raw.showGrid === 'boolean' ? raw.showGrid : true,
    functions: Array.isArray(raw.functions)
      ? raw.functions
          .slice(0, MAX_FUNCTIONS)
          .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
          .map((f, i) => ({ expression: str(f.expression, 200), color: hex(f.color, CHART_COLORS[(i + 1) % CHART_COLORS.length]) }))
      : [],
  };
}

/**
 * Valida un objeto llegado de la base (jsonb). Lo que no se entiende se
 * descarta en vez de romper el render de la página entera.
 */
export function normalizeObject(raw: unknown): CanvasObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return null;
  const data = o.data && typeof o.data === 'object' ? (o.data as Record<string, unknown>) : null;
  if (!data) return null;
  const box = {
    id: o.id,
    x: num(o.x, NaN, -1e5, 1e5),
    y: num(o.y, NaN, -1e5, 1e5),
    width: num(o.width, NaN, 0, 1e5),
    height: num(o.height, NaN, 0, 1e5),
    rotation: num(o.rotation, 0, -360, 360),
  };
  if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) return null;
  switch (o.type) {
    case 'shape': {
      const d = normalizeShapeData(data);
      if (!d) return null;
      return { ...box, type: 'shape', height: isLineKind(d.kind) ? 0 : box.height, data: d };
    }
    case 'chart':
      return { ...box, type: 'chart', data: normalizeChartData(data) };
    case 'cartesian':
      return { ...box, type: 'cartesian', data: normalizeCartesianData(data) };
    case 'image': {
      if (!isValidImageSrc(data.src)) return null;
      return {
        ...box,
        type: 'image',
        width: Math.max(MIN_OBJECT_SIZE, box.width),
        height: Math.max(MIN_OBJECT_SIZE, box.height),
        data: {
          src: data.src,
          alt: str(data.alt, MAX_IMAGE_ALT),
          naturalWidth: num(data.naturalWidth, 0, 0, 1e5),
          naturalHeight: num(data.naturalHeight, 0, 0, 1e5),
        },
      };
    }
    default:
      return null;
  }
}

export function normalizeObjectList(raw: unknown): CanvasObject[] {
  if (!Array.isArray(raw)) return [];
  const out: CanvasObject[] = [];
  for (const item of raw) {
    const o = normalizeObject(item);
    if (o) out.push(o);
  }
  return out;
}

// ── Búsqueda ───────────────────────────────────────────────────

/**
 * Texto de los objetos para `notes.content_text`, así la búsqueda encuentra
 * una página por lo escrito dentro de una forma, el título de una gráfica o
 * sus etiquetas.
 */
export function objectsSearchText(objects: CanvasObject[]): string {
  const parts: string[] = [];
  for (const o of objects) {
    if (o.type === 'shape') {
      if (o.data.text.trim()) parts.push(o.data.text.trim());
    } else if (o.type === 'chart') {
      parts.push(o.data.title, ...o.data.series.map((s) => s.name), ...o.data.rows.map((r) => r.label));
    } else if (o.type === 'image') {
      parts.push(o.data.alt);
    } else {
      parts.push(...o.data.functions.map((f) => `y = ${f.expression}`));
    }
  }
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ');
}
