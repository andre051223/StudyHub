import type { StrokeOptions } from 'perfect-freehand';
import type { InkTool } from '../types';

/** Herramientas de la pestaña Dibujar: lápices, borradores y lazo. */
export type DrawTool = InkTool | 'eraser-stroke' | 'eraser-area' | 'lasso';

export const INK_TOOLS: InkTool[] = ['pen', 'pencil', 'calligraphy', 'marker', 'highlighter'];

export const TOOL_LABELS: Record<DrawTool, string> = {
  pen: 'Bolígrafo',
  pencil: 'Lápiz de grafito',
  calligraphy: 'Pluma caligráfica',
  marker: 'Marcador',
  highlighter: 'Resaltador',
  'eraser-stroke': 'Borrador de trazo',
  'eraser-area': 'Borrador por área',
  lasso: 'Lazo de selección',
};

export const MIN_SIZE = 0.5;
export const MAX_SIZE = 24;

/** Valores iniciales de cada lápiz. */
export const TOOL_DEFAULTS: Record<InkTool, { size: number; opacity: number }> = {
  pen: { size: 3, opacity: 1 },
  pencil: { size: 2, opacity: 0.8 },
  calligraphy: { size: 8, opacity: 1 },
  marker: { size: 6, opacity: 1 },
  highlighter: { size: 18, opacity: 0.35 },
};

/** Solo el lápiz y el resaltador permiten ajustar la opacidad. */
export function supportsOpacity(tool: InkTool): boolean {
  return tool === 'pencil' || tool === 'highlighter';
}

export function isInkTool(tool: DrawTool): tool is InkTool {
  return (INK_TOOLS as DrawTool[]).includes(tool);
}

/** Valida una herramienta leída de localStorage (puede venir de otra versión). */
export function isDrawTool(v: unknown): v is DrawTool {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(TOOL_LABELS, v);
}

/**
 * Opciones de perfect-freehand por lápiz. Con `hasPressure = false` (ratón o
 * dedo sin presión real) el bolígrafo simula la presión por la velocidad.
 * La pluma caligráfica no usa perfect-freehand (ver calligraphy.ts).
 */
export function freehandOptions(tool: InkTool, size: number, hasPressure: boolean, last: boolean): StrokeOptions {
  switch (tool) {
    case 'pencil':
      return {
        size,
        thinning: 0.45,
        smoothing: 0.4,
        streamline: 0.35,
        simulatePressure: !hasPressure,
        last,
      };
    case 'marker':
      return { size, thinning: 0, smoothing: 0.5, streamline: 0.5, simulatePressure: false, last };
    case 'highlighter':
      return {
        size,
        thinning: 0,
        smoothing: 0.6,
        streamline: 0.6,
        simulatePressure: false,
        start: { cap: false },
        end: { cap: false },
        last,
      };
    case 'pen':
    default:
      return {
        size,
        thinning: 0.6,
        smoothing: 0.5,
        streamline: 0.45,
        simulatePressure: !hasPressure,
        start: { taper: 0, cap: true },
        end: { taper: hasPressure ? 0 : size * 2, cap: true },
        last,
      };
  }
}

/** Paleta rápida de 16 colores (tinta y, en la Fase 5, texto). */
export const INK_COLORS = [
  '#1a1a1a', '#4b5563', '#9ca3af', '#ffffff',
  '#dc2626', '#f97316', '#facc15', '#67b31f',
  '#16a34a', '#14b8a6', '#0ea5e9', '#2563eb',
  '#4f46e5', '#9333ea', '#db2777', '#92400e',
];
