/**
 * Reglas del formato de texto de las páginas (pestaña «Inicio» de la cinta).
 *
 * Funciones puras, sin Tiptap ni DOM: las usan la barra de herramientas y las
 * extensiones propias del editor (`components/notes/editor/extensions.ts`), y
 * se prueban en `format.test.ts`.
 */

/** Tamaños de la lista desplegable, en puntos (como en OneNote y Word). */
export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72] as const;
export const MIN_FONT_PT = 8;
export const MAX_FONT_PT = 72;

/** 1 pt = 4/3 px en CSS. */
export function pxToPt(px: number): number {
  return Math.round(px * 0.75 * 2) / 2;
}

/**
 * Lee un tamaño guardado o calculado («12pt», «16px», «12») y lo devuelve en
 * puntos, o null si no se entiende.
 */
export function parseFontSize(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(pt|px)?\s*$/i.exec(value);
  if (!match) return null;
  const n = Number(match[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return match[2]?.toLowerCase() === 'px' ? pxToPt(n) : n;
}

export function clampFontSize(pt: number): number {
  return Math.min(MAX_FONT_PT, Math.max(MIN_FONT_PT, pt));
}

/**
 * Siguiente tamaño de la lista al agrandar (dir = 1) o reducir (dir = -1).
 * Desde un tamaño intermedio (13,5 pt) salta al de la lista más cercano en esa
 * dirección, como hace Word con Ctrl+Mayús+> y Ctrl+Mayús+<.
 */
export function stepFontSize(current: number, dir: 1 | -1): number {
  const pt = clampFontSize(current);
  if (dir === 1) return FONT_SIZES.find((s) => s > pt) ?? MAX_FONT_PT;
  for (let i = FONT_SIZES.length - 1; i >= 0; i--) {
    if (FONT_SIZES[i] < pt) return FONT_SIZES[i];
  }
  return MIN_FONT_PT;
}

/** Número en formato es-CO («13,5»). */
export function formatPt(pt: number): string {
  return pt.toLocaleString('es-CO', { maximumFractionDigits: 1 });
}

export interface FontOption {
  label: string;
  /** Valor CSS de `font-family`; null = la letra por defecto (Roboto). */
  value: string | null;
}

/**
 * Tipos de letra. Roboto es la de la aplicación, así que elegirla quita el
 * estilo en vez de fijarlo. Caveat (manuscrita) llega por next/font en el
 * layout raíz como `--font-caveat`; el resto son fuentes del sistema con su
 * familia genérica de respaldo.
 */
export const FONT_FAMILIES: FontOption[] = [
  { label: 'Roboto', value: null },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Courier New', value: '"Courier New", Courier, monospace' },
  { label: 'Caveat (manuscrita)', value: 'var(--font-caveat), cursive' },
];

function normalizeFamily(value: string): string {
  return value.toLowerCase().replace(/["'\s]/g, '');
}

/**
 * Opción de la lista que corresponde a un `font-family` guardado. El
 * navegador puede reescribir las comillas o los espacios al leer el estilo,
 * así que se compara normalizado y, si no coincide entero, por la primera
 * familia.
 */
export function matchFontFamily(value: string | null | undefined): FontOption | null {
  if (!value) return FONT_FAMILIES[0];
  const norm = normalizeFamily(value);
  const exact = FONT_FAMILIES.find((f) => f.value && normalizeFamily(f.value) === norm);
  if (exact) return exact;
  const first = norm.split(',')[0];
  return FONT_FAMILIES.find((f) => f.value && normalizeFamily(f.value).split(',')[0] === first) ?? null;
}

/** Interlineado en múltiplos del renglón del papel. */
export const LINE_SPACINGS = [1, 1.5, 2, 2.5, 3] as const;

export function parseLineSpacing(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return (LINE_SPACINGS as readonly number[]).includes(n) && n !== 1 ? n : null;
}

/** Niveles de sangría de un párrafo o encabezado (cada uno, 2 em). */
export const MAX_INDENT = 8;
export const INDENT_EM = 2;

export function clampIndent(level: unknown): number {
  const n = typeof level === 'number' ? level : Number(level);
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_INDENT, Math.max(0, Math.round(n)));
}
