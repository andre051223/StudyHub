'use client';

import { useCallback, useEffect, useState } from 'react';
import type { InkTool, LineStyle } from '@/lib/types';
import { LINE_STYLES } from '@/lib/canvas/objects';
import { isDrawTool, MAX_SIZE, MIN_SIZE, TOOL_DEFAULTS, type DrawTool, INK_TOOLS } from '@/lib/ink/tools';
import { isInputMode, type InputMode } from '@/lib/ink/input';
import type { PaperColor } from '../paper';

/** Lápiz guardado en una de las 4 ranuras de favoritos. */
export interface FavoritePen {
  tool: InkTool;
  color: string;
  size: number;
}

export interface InkSettings {
  tool: DrawTool;
  color: string;
  sizes: Record<InkTool, number>;
  opacities: Record<InkTool, number>;
  eraserSize: number;
  recentColors: string[];
  favorites: (FavoritePen | null)[];
  /**
   * Modo de entrada, independiente de la pestaña de la cinta
   * (`lib/ink/input.ts`): «Lápiz y teclado» (`auto`, por defecto), «Solo
   * dibujo» (`draw`) o «Solo texto» (`text`).
   */
  inputMode: InputMode;
  /** El usuario eligió el modo a mano (no se le vuelve a sugerir). */
  inputModeManual: boolean;
  /**
   * «Dibujar con el dedo»: en «Solo dibujo» el dedo también dibuja. Apagado
   * por defecto: con lápiz, el dedo solo desplaza la hoja (rechazo de palma).
   */
  touchDraw: boolean;
  /** Ya se mostró el aviso del modo lápiz y teclado al detectar un lápiz. */
  penHintShown: boolean;
  ruler: boolean;
  paperColor: PaperColor;
  paperMargin: boolean;
  /** Dónde se fija la cinta: arriba (por defecto) o abajo, cómodo en tablet. */
  ribbonDock: 'top' | 'bottom';
  /** Ofrecer convertir un trazo en forma al mantener el lápiz quieto. */
  shapeRecognition: boolean;
  /** Estilo con el que se dibujan las formas nuevas (el último usado). */
  shapeStyle: ShapeStyle;
  /**
   * Zoom de la página (escala absoluta, 1 = 100 %). `null` = ajustar al ancho
   * disponible. Se recuerda por dispositivo: en tablet suele interesar una
   * hoja más grande que la pantalla y desplazarse.
   */
  pageZoom: number | null;
}

export const MIN_PAGE_ZOOM = 0.3;
export const MAX_PAGE_ZOOM = 3;

export function clampPageZoom(z: number): number {
  return Math.round(Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, z)) * 100) / 100;
}

export interface ShapeStyle {
  stroke: string;
  fill: string | null;
  strokeWidth: number;
  lineStyle: LineStyle;
}

const KEY = 'studyhub_ink_settings';
const HEX = /^#[0-9a-fA-F]{6}$/;

function defaults(): InkSettings {
  return {
    tool: 'pen',
    color: '#1a1a1a',
    sizes: Object.fromEntries(INK_TOOLS.map((t) => [t, TOOL_DEFAULTS[t].size])) as Record<InkTool, number>,
    opacities: Object.fromEntries(INK_TOOLS.map((t) => [t, TOOL_DEFAULTS[t].opacity])) as Record<InkTool, number>,
    eraserSize: 16,
    recentColors: [],
    favorites: [
      { tool: 'pen', color: '#1a1a1a', size: 3 },
      { tool: 'pen', color: '#2563eb', size: 3 },
      { tool: 'pen', color: '#dc2626', size: 3 },
      { tool: 'highlighter', color: '#facc15', size: 18 },
    ],
    inputMode: 'auto',
    inputModeManual: false,
    touchDraw: false,
    penHintShown: false,
    ruler: false,
    paperColor: 'white',
    paperMargin: true,
    ribbonDock: 'top',
    shapeRecognition: true,
    shapeStyle: { stroke: '#1a1a1a', fill: null, strokeWidth: 2, lineStyle: 'solid' },
    pageZoom: null,
  };
}

/** Lo guardado puede venir de otra versión o estar corrupto: se valida campo a campo. */
function load(): InkSettings {
  const base = defaults();
  let raw: unknown;
  try {
    raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
  } catch {
    return base;
  }
  if (!raw || typeof raw !== 'object') return base;
  // `penOnly` y `autoSwitch` son de la versión anterior (el modo iba atado a
  // la pestaña). Quien tenía activo cualquiera de los dos pasa a «Lápiz y
  // teclado», que es además el valor por defecto.
  const s = raw as Partial<InkSettings> & { penOnly?: unknown; autoSwitch?: unknown };
  const inputMode: InputMode = isInputMode(s.inputMode)
    ? s.inputMode
    : s.penOnly === true || s.autoSwitch === true
      ? 'auto'
      : base.inputMode;
  const clampSize = (n: unknown, fallback: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, n)) : fallback;
  return {
    ...base,
    // Una herramienta desconocida dejaba el lápiz sin dibujar y, además,
    // bloqueaba el desplazamiento con el dedo (NotePage marcaba el lápiz como
    // activo sin abrir ninguna interacción que lo cerrara).
    tool: isDrawTool(s.tool) ? s.tool : base.tool,
    color: typeof s.color === 'string' && HEX.test(s.color) ? s.color : base.color,
    sizes: Object.fromEntries(INK_TOOLS.map((t) => [t, clampSize(s.sizes?.[t], base.sizes[t])])) as Record<InkTool, number>,
    opacities: Object.fromEntries(
      INK_TOOLS.map((t) => {
        const v = s.opacities?.[t];
        return [t, typeof v === 'number' && v >= 0.05 && v <= 1 ? v : base.opacities[t]];
      })
    ) as Record<InkTool, number>,
    eraserSize: typeof s.eraserSize === 'number' && s.eraserSize >= 4 && s.eraserSize <= 80 ? s.eraserSize : base.eraserSize,
    recentColors: Array.isArray(s.recentColors) ? s.recentColors.filter((c) => HEX.test(c)).slice(0, 8) : [],
    favorites:
      Array.isArray(s.favorites) && s.favorites.length === 4
        ? s.favorites.map((f) =>
            f && INK_TOOLS.includes(f.tool) && HEX.test(f.color) ? { ...f, size: clampSize(f.size, 3) } : null
          )
        : base.favorites,
    inputMode,
    inputModeManual: s.inputModeManual === true && isInputMode(s.inputMode),
    touchDraw: s.touchDraw === true,
    penHintShown: s.penHintShown === true,
    ruler: false, // La regla no se recuerda: arrancar con ella activa desconcierta.
    paperColor: s.paperColor === 'cream' || s.paperColor === 'dark' ? s.paperColor : 'white',
    paperMargin: typeof s.paperMargin === 'boolean' ? s.paperMargin : base.paperMargin,
    ribbonDock: s.ribbonDock === 'bottom' ? 'bottom' : 'top',
    shapeRecognition: typeof s.shapeRecognition === 'boolean' ? s.shapeRecognition : base.shapeRecognition,
    shapeStyle: {
      stroke: typeof s.shapeStyle?.stroke === 'string' && HEX.test(s.shapeStyle.stroke) ? s.shapeStyle.stroke : base.shapeStyle.stroke,
      fill: typeof s.shapeStyle?.fill === 'string' && HEX.test(s.shapeStyle.fill) ? s.shapeStyle.fill : null,
      strokeWidth: clampSize(s.shapeStyle?.strokeWidth, base.shapeStyle.strokeWidth),
      lineStyle: LINE_STYLES.includes(s.shapeStyle?.lineStyle as LineStyle) ? (s.shapeStyle!.lineStyle as LineStyle) : 'solid',
    },
    pageZoom: typeof s.pageZoom === 'number' && Number.isFinite(s.pageZoom) ? clampPageZoom(s.pageZoom) : null,
  };
}

/**
 * Ajustes de dibujo del usuario (herramienta, colores, grosores, favoritos,
 * rechazo de palma). Se recuerdan en localStorage, que puede no estar
 * disponible: entonces duran lo que dure la visita.
 *
 * Solo se usa en componentes cargados con `ssr: false`, así que leer
 * localStorage en el estado inicial no provoca desajustes de hidratación.
 */
export function useInkSettings() {
  const [settings, setSettings] = useState<InkSettings>(load);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // Sin almacenamiento: se ignora.
    }
  }, [settings]);

  const update = useCallback((patch: Partial<InkSettings> | ((s: InkSettings) => Partial<InkSettings>)) => {
    setSettings((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }));
  }, []);

  /** Elige un color y lo apunta en «colores recientes». */
  const pickColor = useCallback((color: string) => {
    setSettings((prev) => ({
      ...prev,
      color,
      recentColors: [color, ...prev.recentColors.filter((c) => c !== color)].slice(0, 8),
    }));
  }, []);

  return { settings, update, pickColor };
}
