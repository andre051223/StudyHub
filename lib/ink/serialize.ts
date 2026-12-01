import type { CanvasObject, InkStroke, InkTool } from '../types';
import { DEFAULT_PAGE_HEIGHT, MAX_PAGE_WIDTH, MAX_STORED_PAGE_HEIGHT, MIN_PAGE_WIDTH } from './points';
import { normalizeObjectList } from '../canvas/objects';

/** A partir de aquí se sugiere dividir la página (Fase 4). */
export const MAX_CANVAS_BYTES = 2 * 1024 * 1024;

const TOOLS: InkTool[] = ['pen', 'pencil', 'calligraphy', 'marker', 'highlighter'];
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Tamaño en bytes (UTF-8) de lo que se guarda en note_canvas. */
export function canvasBytes(strokes: InkStroke[], objects: CanvasObject[]): number {
  return new TextEncoder().encode(JSON.stringify({ strokes, objects })).length;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Valida lo que llega de la base (jsonb): descarta trazos con forma
 * inesperada en lugar de romper el render de la página entera.
 */
export function normalizeStrokes(raw: unknown): InkStroke[] {
  if (!Array.isArray(raw)) return [];
  const out: InkStroke[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    if (typeof s.id !== 'string' || !s.id) continue;
    if (!TOOLS.includes(s.tool as InkTool)) continue;
    if (typeof s.color !== 'string' || !HEX.test(s.color)) continue;
    if (!isFiniteNumber(s.size) || s.size <= 0) continue;
    if (!Array.isArray(s.points) || s.points.length < 3 || !s.points.every(isFiniteNumber)) continue;
    out.push({
      id: s.id,
      tool: s.tool as InkTool,
      color: s.color,
      size: s.size,
      opacity: isFiniteNumber(s.opacity) ? Math.min(1, Math.max(0.05, s.opacity)) : 1,
      points: (s.points as number[]).slice(0, s.points.length - (s.points.length % 3)),
    });
  }
  return out;
}

/** Objetos (formas y gráficas): validación completa en lib/canvas/objects.ts. */
export function normalizeObjects(raw: unknown): CanvasObject[] {
  return normalizeObjectList(raw);
}

export function normalizePageHeight(raw: unknown): number {
  return isFiniteNumber(raw) && raw >= 400 && raw <= MAX_STORED_PAGE_HEIGHT ? Math.round(raw) : DEFAULT_PAGE_HEIGHT;
}

/** Ancho de la hoja (960–4800); sin valor válido, el de siempre (960). */
export function normalizePageWidth(raw: unknown): number {
  return isFiniteNumber(raw) && raw >= MIN_PAGE_WIDTH && raw <= MAX_PAGE_WIDTH ? Math.round(raw) : MIN_PAGE_WIDTH;
}
