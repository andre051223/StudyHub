import type { CSSProperties } from 'react';
import type { PaperType } from '@/lib/types';

export const PAPER_TYPES: PaperType[] = ['blank', 'ruled', 'grid', 'dotted'];

export const PAPER_LABELS: Record<PaperType, string> = {
  blank: 'En blanco',
  ruled: 'Rayado',
  grid: 'Cuadriculado',
  dotted: 'Punteado',
};

export type PaperColor = 'white' | 'cream' | 'dark';

export const PAPER_COLORS: PaperColor[] = ['white', 'cream', 'dark'];

export const PAPER_COLOR_LABELS: Record<PaperColor, string> = {
  white: 'Blanco',
  cream: 'Crema',
  dark: 'Gris oscuro',
};

/**
 * Colores del papel. Son fijos a propósito, no tokens del tema: el papel es
 * claro aunque la app esté en modo oscuro, como un cuaderno real. Solo el
 * marco de la aplicación sigue el tema.
 */
export const PAPER_PALETTE: Record<PaperColor, { background: string; line: string; dot: string; text: string; margin: string }> = {
  white: { background: '#ffffff', line: 'rgba(70, 110, 180, 0.28)', dot: 'rgba(70, 90, 120, 0.45)', text: '#1a1a1a', margin: 'rgba(220, 38, 38, 0.45)' },
  cream: { background: '#fdf6e3', line: 'rgba(120, 100, 60, 0.28)', dot: 'rgba(110, 90, 60, 0.45)', text: '#2b2418', margin: 'rgba(200, 60, 40, 0.45)' },
  dark: { background: '#2b2f36', line: 'rgba(255, 255, 255, 0.14)', dot: 'rgba(255, 255, 255, 0.28)', text: '#e8eaed', margin: 'rgba(248, 113, 113, 0.45)' },
};

/** Posición del margen rojo en papel rayado (px lógicos desde la izquierda). */
export const MARGIN_X = 72;

interface PaperOptions {
  color?: PaperColor;
  /** Margen rojo vertical (solo papel rayado). */
  margin?: boolean;
}

/**
 * Fondo CSS del papel con la separación indicada (en las unidades del
 * contenedor). Lo usan las miniaturas del selector de papel y la página.
 */
export function paperBackground(type: PaperType, spacing: number, options: PaperOptions = {}): CSSProperties {
  const s = Math.max(4, spacing);
  const palette = PAPER_PALETTE[options.color ?? 'white'];
  const base: CSSProperties = { backgroundColor: palette.background };
  switch (type) {
    case 'ruled': {
      const lines = `repeating-linear-gradient(to bottom, transparent 0, transparent ${s - 1}px, ${palette.line} ${s - 1}px, ${palette.line} ${s}px)`;
      if (!options.margin) return { ...base, backgroundImage: lines };
      const margin = `linear-gradient(to right, transparent ${MARGIN_X}px, ${palette.margin} ${MARGIN_X}px, ${palette.margin} ${MARGIN_X + 1.5}px, transparent ${MARGIN_X + 1.5}px)`;
      return { ...base, backgroundImage: `${margin}, ${lines}` };
    }
    case 'grid':
      return {
        ...base,
        backgroundImage: `linear-gradient(to right, ${palette.line} 1px, transparent 1px), linear-gradient(to bottom, ${palette.line} 1px, transparent 1px)`,
        backgroundSize: `${s}px ${s}px`,
      };
    case 'dotted':
      return {
        ...base,
        backgroundImage: `radial-gradient(circle, ${palette.dot} 1px, transparent 1.3px)`,
        backgroundSize: `${s}px ${s}px`,
      };
    default:
      return base;
  }
}
