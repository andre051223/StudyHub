import { describe, it, expect } from 'vitest';
import type { InkStroke } from '../types';
import { createShape } from '../canvas/objects';
import {
  DEFAULT_PAGE_HEIGHT,
  MAX_PAGE_HEIGHT,
  MAX_PAGE_WIDTH,
  MIN_PAGE_WIDTH,
  TEXT_COLUMN_WIDTH,
} from './points';
import { normalizePageWidth } from './serialize';
import {
  GROW_MARGIN,
  GROW_STEP,
  canExpand,
  canTrim,
  contentBounds,
  expandPage,
  growForBounds,
  growForText,
  mergePageSize,
  trimToContent,
  type PageSize,
} from './page';

const START: PageSize = { width: MIN_PAGE_WIDTH, height: DEFAULT_PAGE_HEIGHT };

function stroke(points: number[], size = 2): InkStroke {
  return { id: `s${points.join('-')}`, tool: 'pen', color: '#000000', size, opacity: 1, points };
}

describe('constantes', () => {
  it('la columna del texto sigue en 960 y los máximos son 5 hojas', () => {
    expect(TEXT_COLUMN_WIDTH).toBe(960);
    expect(MIN_PAGE_WIDTH).toBe(960);
    expect(MAX_PAGE_WIDTH).toBe(4800);
    expect(MAX_PAGE_HEIGHT).toBe(6790);
  });
});

describe('normalizePageWidth', () => {
  it('acepta 960–4800 y redondea', () => {
    expect(normalizePageWidth(960)).toBe(960);
    expect(normalizePageWidth(2000.4)).toBe(2000);
    expect(normalizePageWidth(4800)).toBe(4800);
  });

  it('sin valor válido (fila antigua, dato corrupto) vuelve a 960', () => {
    expect(normalizePageWidth(undefined)).toBe(960);
    expect(normalizePageWidth(null)).toBe(960);
    expect(normalizePageWidth('1200')).toBe(960);
    expect(normalizePageWidth(500)).toBe(960);
    expect(normalizePageWidth(9000)).toBe(960);
    expect(normalizePageWidth(Number.NaN)).toBe(960);
  });
});

describe('growForBounds', () => {
  it('un trazo cerca del borde derecho ensancha la hoja', () => {
    const next = growForBounds(START, { maxX: 800, maxY: 100 });
    expect(next.width).toBe(800 + GROW_STEP);
    expect(next.height).toBe(DEFAULT_PAGE_HEIGHT);
  });

  it('el ancho no pasa de 4800', () => {
    expect(growForBounds({ width: 4700, height: 1358 }, { maxX: 4700, maxY: 100 }).width).toBe(4800);
  });

  it('el alto no pasa de 6790', () => {
    expect(growForBounds({ width: 960, height: 6500 }, { maxX: 100, maxY: 6400 }).height).toBe(6790);
  });

  it('crece en los dos ejes a la vez', () => {
    expect(growForBounds(START, { maxX: 900, maxY: 1300 })).toEqual({ width: 900 + GROW_STEP, height: 1300 + GROW_STEP });
  });

  it('lejos de los bordes no cambia (misma referencia)', () => {
    expect(growForBounds(START, { maxX: 500, maxY: 500 })).toBe(START);
  });

  it('nunca reduce', () => {
    const big = { width: 3000, height: 5000 };
    expect(growForBounds(big, { maxX: 10, maxY: 10 })).toBe(big);
  });

  it('una página existente más alta que el límite conserva su alto', () => {
    const tall = { width: 960, height: 8000 };
    expect(growForBounds(tall, { maxX: 100, maxY: 7990 }).height).toBe(8000);
  });

  it('una página más alta que el límite sí puede crecer a la derecha', () => {
    expect(growForBounds({ width: 960, height: 8000 }, { maxX: 900, maxY: 7990 })).toEqual({ width: 900 + GROW_STEP, height: 8000 });
  });

  it('sin caja (nada dibujado) no cambia', () => {
    expect(growForBounds(START, null)).toBe(START);
    expect(growForBounds(START, { maxX: -Infinity, maxY: -Infinity })).toBe(START);
  });
});

describe('growForText', () => {
  it('el texto hace crecer solo el alto', () => {
    expect(growForText(START, 1300)).toEqual({ width: 960, height: Math.ceil(1300 + GROW_MARGIN + GROW_STEP / 2) });
  });

  it('el texto puede pasar del alto máximo (si no, quedaría oculto)', () => {
    expect(growForText({ width: 960, height: 6790 }, 6700).height).toBeGreaterThan(MAX_PAGE_HEIGHT);
  });

  it('un texto corto no cambia nada', () => {
    expect(growForText(START, 400)).toBe(START);
  });
});

describe('expandPage', () => {
  it('a la derecha suma una hoja (960)', () => {
    expect(expandPage(START, 'right')).toEqual({ size: { width: 1920, height: DEFAULT_PAGE_HEIGHT }, atLimit: false });
  });

  it('hacia abajo suma una hoja (1358)', () => {
    expect(expandPage(START, 'down').size).toEqual({ width: 960, height: 2716 });
  });

  it('a la derecha con 4800: sin cambio y en el límite', () => {
    const full = { width: 4800, height: 1358 };
    const r = expandPage(full, 'right');
    expect(r.size).toBe(full);
    expect(r.atLimit).toBe(true);
  });

  it('hacia abajo con 6000 se queda en 6790', () => {
    expect(expandPage({ width: 960, height: 6000 }, 'down')).toEqual({ size: { width: 960, height: 6790 }, atLimit: true });
  });

  it('una página de 8000 de alto no amplía hacia abajo, sí a la derecha', () => {
    const tall = { width: 960, height: 8000 };
    expect(canExpand(tall, 'down')).toBe(false);
    expect(expandPage(tall, 'down').size).toBe(tall);
    expect(canExpand(tall, 'right')).toBe(true);
  });

  it('cinco ampliaciones a la derecha llegan exactamente a 4800', () => {
    let size: PageSize = START;
    for (let i = 0; i < 6; i++) size = expandPage(size, 'right').size;
    expect(size.width).toBe(4800);
  });
});

describe('contentBounds', () => {
  it('une trazos y objetos', () => {
    const shape = createShape('rect', { x: 1000, y: 50, width: 200, height: 100 });
    const b = contentBounds([stroke([10, 10, 0.5, 100, 2000, 0.5])], [shape]);
    expect(b).not.toBeNull();
    expect(b!.maxX).toBeGreaterThanOrEqual(1200);
    expect(b!.maxY).toBeGreaterThanOrEqual(2000);
  });

  it('página vacía: null', () => {
    expect(contentBounds([], [])).toBeNull();
  });
});

describe('trimToContent', () => {
  it('con todo en la columna original, el ancho vuelve a 960', () => {
    expect(trimToContent({ width: 3840, height: 1358 }, { maxX: 700, maxY: 600 }, 300).width).toBe(960);
  });

  it('con texto de 2000 de alto y sin tinta, el alto queda en 2000 + GROW_MARGIN', () => {
    expect(trimToContent({ width: 960, height: 6000 }, null, 2000)).toEqual({ width: 960, height: 2000 + GROW_MARGIN });
  });

  it('no corta la tinta de la derecha ni la de abajo', () => {
    const r = trimToContent({ width: 4800, height: 6790 }, { maxX: 2500.3, maxY: 3000 }, 500);
    expect(r).toEqual({ width: Math.ceil(2500.3 + GROW_MARGIN), height: 3000 + GROW_MARGIN });
  });

  it('nunca baja de 960 × DEFAULT_PAGE_HEIGHT', () => {
    expect(trimToContent({ width: 2000, height: 3000 }, null, 0)).toEqual({ width: 960, height: DEFAULT_PAGE_HEIGHT });
  });

  it('nunca agranda la hoja', () => {
    const size = { width: 960, height: 1358 };
    expect(trimToContent(size, { maxX: 5000, maxY: 9000 }, 0)).toBe(size);
  });

  it('puede reducir una página más alta que el límite', () => {
    expect(trimToContent({ width: 960, height: 8000 }, { maxX: 300, maxY: 3000 }, 200).height).toBe(3000 + GROW_MARGIN);
  });

  it('canTrim: deshabilitado si no hay nada que recortar', () => {
    expect(canTrim(START, { maxX: 300, maxY: 300 }, 100)).toBe(false);
    expect(canTrim({ width: 1920, height: 1358 }, { maxX: 300, maxY: 300 }, 100)).toBe(true);
  });

  it('tras recortar, el crecimiento automático no vuelve a ampliar (sin oscilación)', () => {
    const content = { maxX: 1500, maxY: 2000 };
    const trimmed = trimToContent({ width: 4800, height: 6790 }, content, 2100);
    expect(growForBounds(trimmed, content)).toBe(trimmed);
    expect(growForText(trimmed, 2100)).toBe(trimmed);
  });
});

describe('mergePageSize', () => {
  const base = { width: 2880, height: 1358 };

  it('un recorte de la otra pestaña se respeta si aquí no cambió el tamaño', () => {
    const remote = { width: 960, height: 1358 };
    expect(mergePageSize(base, base, remote, { maxX: 500, maxY: 500 }, 200)).toEqual(remote);
  });

  it('si solo cambió aquí, gana lo local', () => {
    const local = { width: 3840, height: 1358 };
    expect(mergePageSize(base, local, base, null, 0)).toEqual(local);
  });

  it('si cambió en las dos, el mayor por eje', () => {
    const local = { width: 3840, height: 1358 };
    const remote = { width: 960, height: 2716 };
    expect(mergePageSize(base, local, remote, null, 0)).toEqual({ width: 3840, height: 2716 });
  });

  it('el recorte remoto no deja fuera lo que esta pestaña dibujó a la derecha', () => {
    const remote = { width: 960, height: 1358 };
    const r = mergePageSize(base, base, remote, { maxX: 2000, maxY: 500 }, 200);
    expect(r.width).toBeGreaterThanOrEqual(2000 + GROW_MARGIN);
  });

  it('el recorte remoto no oculta el texto con teclado', () => {
    const remote = { width: 960, height: 1358 };
    const r = mergePageSize({ width: 960, height: 4000 }, { width: 960, height: 4000 }, remote, null, 3000);
    expect(r.height).toBeGreaterThanOrEqual(3000 + GROW_MARGIN);
  });
});
