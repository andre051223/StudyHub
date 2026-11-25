import { describe, it, expect } from 'vitest';
import type { InkStroke } from '../types';
import { flattenTriples, round1, toTriples, type Triple } from './points';
import { isDrawTool } from './tools';
import {
  boxesIntersect,
  distanceToSegment,
  pointInPolygon,
  snapLine,
  straightPoints,
  strokeBounds,
  strokeHitTest,
  strokeInLasso,
  transformStroke,
  unionBoxes,
} from './geometry';
import { simplifyTriples, finalizeStroke } from './simplify';
import { densify, eraseArea, eraseWholeStrokes, splitStrokeByCircle } from './eraser';
import { canvasBytes, MAX_CANVAS_BYTES, normalizeStrokes, normalizePageHeight } from './serialize';
import { createHistory, pushHistory, redo, undo } from './history';
import { mergeById } from './merge';
import { calligraphyOutline } from './calligraphy';

function stroke(id: string, triples: Triple[], size = 2): InkStroke {
  return { id, tool: 'pen', color: '#1a1a1a', size, opacity: 1, points: flattenTriples(triples) };
}

/** Línea horizontal de x0 a x1 en y, con un punto por unidad. */
function hline(id: string, x0: number, x1: number, y: number, size = 2): InkStroke {
  const t: Triple[] = [];
  for (let x = x0; x <= x1; x++) t.push([x, y, 0.5]);
  return stroke(id, t, size);
}

let counter = 0;
const newId = () => `nuevo-${++counter}`;

describe('puntos', () => {
  it('redondea a 1 decimal y aplana en triples', () => {
    expect(round1(1.26)).toBe(1.3);
    const flat = flattenTriples([[1.234, 5.678, 0.333]]);
    expect(flat).toEqual([1.2, 5.7, 0.33]);
    expect(toTriples(flat)).toEqual([[1.2, 5.7, 0.33]]);
  });
});

describe('cajas delimitadoras', () => {
  it('incluyen la mitad del grosor', () => {
    expect(strokeBounds(hline('a', 10, 20, 50, 4))).toEqual({ minX: 8, minY: 48, maxX: 22, maxY: 52 });
  });

  it('se unen y detectan solapes', () => {
    const a = strokeBounds(hline('a', 0, 10, 0));
    const b = strokeBounds(hline('b', 20, 30, 0));
    expect(boxesIntersect(a, b)).toBe(false);
    expect(unionBoxes([a, b])).toMatchObject({ minX: -1, maxX: 31 });
  });
});

describe('detección de impacto', () => {
  it('mide la distancia a un segmento', () => {
    expect(distanceToSegment(5, 3, 0, 0, 10, 0)).toBe(3);
    expect(distanceToSegment(-4, 3, 0, 0, 10, 0)).toBe(5);
  });

  it('toca el trazo contando su grosor y el radio del borrador', () => {
    const s = hline('a', 0, 100, 50, 4);
    expect(strokeHitTest(s, 50, 55, 4)).toBe(true); // 5 ≤ 4 + 2
    expect(strokeHitTest(s, 50, 60, 4)).toBe(false);
  });

  it('el lazo selecciona el trazo con la mayor parte dentro', () => {
    const square = [0, 0, 100, 0, 100, 100, 0, 100];
    expect(pointInPolygon(50, 50, square)).toBe(true);
    expect(strokeInLasso(hline('a', 10, 90, 50), square)).toBe(true);
    expect(strokeInLasso(hline('b', 60, 200, 50), square)).toBe(false);
  });
});

describe('borrador', () => {
  it('por trazo quita el trazo completo', () => {
    const r = eraseWholeStrokes([hline('a', 0, 100, 0), hline('b', 0, 100, 200)], 50, 0, 5);
    expect(r.changed).toBe(true);
    expect(r.strokes.map((s) => s.id)).toEqual(['b']);
  });

  it('por área divide el trazo en el punto de corte', () => {
    const parts = splitStrokeByCircle(hline('a', 0, 100, 0), 50, 0, 5, newId);
    expect(parts).toHaveLength(2);
    expect(parts[0].id).toBe('a');
    expect(parts[1].id).not.toBe('a');
    const firstEnd = parts[0].points[parts[0].points.length - 3];
    const secondStart = parts[1].points[0];
    expect(firstEnd).toBeLessThan(50 - 5);
    expect(secondStart).toBeGreaterThan(50 + 5);
  });

  it('corta también un tramo largo sin puntos dentro del círculo', () => {
    const sparse = stroke('a', [[0, 0, 0.5], [100, 0, 0.5]]);
    expect(splitStrokeByCircle(sparse, 50, 0, 5, newId)).toHaveLength(2);
    expect(densify([[0, 0, 0], [10, 0, 1]], 2).length).toBeGreaterThan(2);
  });

  it('sin tocar nada devuelve los mismos trazos', () => {
    const strokes = [hline('a', 0, 100, 0)];
    const r = eraseArea(strokes, 50, 300, 5, newId);
    expect(r.changed).toBe(false);
    expect(r.strokes).toBe(strokes);
  });

  it('no añade puntos al trazo al borrar (antes se densificaba entero)', () => {
    const s = hline('a', 0, 300, 0);
    const before = s.points.length / 3;
    const parts = splitStrokeByCircle(s, 150, 0, 10, newId);
    const after = parts.reduce((n, p) => n + p.points.length / 3, 0);
    expect(parts).toHaveLength(2);
    expect(after).toBeLessThanOrEqual(before);
  });

  it('corta justo en el borde del círculo, con la presión interpolada', () => {
    const sparse = stroke('a', [[0, 0, 0], [100, 0, 1]]);
    const [left, right] = splitStrokeByCircle(sparse, 50, 0, 5, newId);
    // Alcance = radio 5 + medio grosor 1 (+ un margen mínimo).
    expect(left.points.slice(-3)[0]).toBeCloseTo(44, 0);
    expect(right.points[0]).toBeCloseTo(56, 0);
    expect(left.points.slice(-3)[2]).toBeCloseTo(0.44, 1);
  });

  it('con el borrador quieto, la segunda pasada no vuelve a cortar', () => {
    const first = eraseArea([hline('a', 0, 100, 0)], 50, 0.03, 5, newId);
    expect(first.changed).toBe(true);
    const again = eraseArea(first.strokes, 50, 0.03, 5, newId);
    expect(again.changed).toBe(false);
    expect(again.strokes).toBe(first.strokes);
  });

  it('borrar el extremo deja un solo tramo y uno de un punto desaparece', () => {
    expect(splitStrokeByCircle(hline('a', 0, 100, 0), 0, 0, 5, newId)).toHaveLength(1);
    expect(splitStrokeByCircle(stroke('p', [[10, 10, 0.5]]), 10, 10, 5, newId)).toHaveLength(0);
  });

  it('por trazo sin tocar nada devuelve la misma lista', () => {
    const strokes = [hline('a', 0, 100, 0)];
    expect(eraseWholeStrokes(strokes, 50, 300, 5).strokes).toBe(strokes);
  });
});

describe('simplificación', () => {
  it('quita los puntos colineales y conserva los extremos', () => {
    const t: Triple[] = Array.from({ length: 50 }, (_, i) => [i, 0, 0.5]);
    expect(simplifyTriples(t)).toEqual([[0, 0, 0.5], [49, 0, 0.5]]);
  });

  it('conserva las esquinas', () => {
    const t: Triple[] = [[0, 0, 0.5], [5, 0, 0.5], [10, 0, 0.5], [10, 5, 0.5], [10, 10, 0.5]];
    expect(simplifyTriples(t)).toContainEqual([10, 0, 0.5]);
  });

  it('conserva un punto donde la presión cambia mucho', () => {
    const t: Triple[] = [[0, 0, 0.2], [5, 0, 0.9], [10, 0, 0.2]];
    expect(simplifyTriples(t)).toHaveLength(3);
  });

  it('finalizeStroke reduce el tamaño del trazo', () => {
    const s = hline('a', 0, 200, 10);
    expect(finalizeStroke(s).points.length).toBeLessThan(s.points.length);
  });
});

describe('transformaciones y regla', () => {
  it('mueve y escala un trazo con su grosor', () => {
    const t = transformStroke(stroke('a', [[10, 10, 0.5], [20, 10, 0.5]], 2), {
      scale: 2,
      originX: 10,
      originY: 10,
      dx: 5,
    });
    expect(t.points).toEqual([15, 10, 0.5, 35, 10, 0.5]);
    expect(t.size).toBe(4);
  });

  it('la regla ajusta casi-horizontales a horizontal exacta', () => {
    const [x, y] = snapLine([0, 0, 0.5], [100, 3, 0.5]);
    expect(y).toBeCloseTo(0);
    expect(x).toBeCloseTo(Math.hypot(100, 3));
    expect(straightPoints([0, 0, 0.5], [20, 0, 0.5]).length / 3).toBeGreaterThan(2);
  });
});

describe('serialización', () => {
  it('descarta trazos con forma inválida', () => {
    const valid = hline('a', 0, 5, 0);
    expect(
      normalizeStrokes([valid, { id: 'x' }, { ...valid, id: 'b', color: 'rojo' }, null, { ...valid, id: 'c', tool: 'spray' }])
    ).toEqual([valid]);
    expect(normalizeStrokes('nada')).toEqual([]);
  });

  it('mide el tamaño y lo compara con el límite de 2 MB', () => {
    expect(canvasBytes([], [])).toBeLessThan(100);
    expect(MAX_CANVAS_BYTES).toBe(2 * 1024 * 1024);
  });

  it('acota el alto de la página', () => {
    expect(normalizePageHeight(50)).toBe(1358);
    expect(normalizePageHeight(2000)).toBe(2000);
  });
});

describe('deshacer y rehacer', () => {
  it('recorre la pila en ambos sentidos y descarta el futuro al escribir', () => {
    let h = createHistory<number[]>([]);
    h = pushHistory(h, [1]);
    h = pushHistory(h, [1, 2]);
    h = undo(h);
    expect(h.present).toEqual([1]);
    h = redo(h);
    expect(h.present).toEqual([1, 2]);
    h = undo(h);
    h = pushHistory(h, [1, 3]);
    expect(h.future).toEqual([]);
    expect(undo(undo(undo(h))).present).toEqual([]);
  });

  it('respeta el límite de instantáneas', () => {
    let h = createHistory(0);
    for (let i = 1; i <= 10; i++) h = pushHistory(h, i, 3);
    expect(h.past).toEqual([7, 8, 9]);
  });
});

describe('combinación entre pestañas', () => {
  const a = { id: 'a', v: 1 };
  const b = { id: 'b', v: 1 };
  const c = { id: 'c', v: 1 };

  it('conserva lo añadido en ambas pestañas', () => {
    const merged = mergeById([a], [a, b], [a, c]);
    expect(merged.map((x) => x.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('respeta lo borrado aquí y lo borrado allí si aquí no se tocó', () => {
    expect(mergeById([a, b], [b], [a, b]).map((x) => x.id)).toEqual(['b']);
    expect(mergeById([a, b], [a, b], [b]).map((x) => x.id)).toEqual(['b']);
  });

  it('gana el cambio local sobre el mismo trazo', () => {
    const local = { id: 'a', v: 2 };
    const remote = { id: 'a', v: 3 };
    expect(mergeById([a], [local], [remote])).toEqual([local]);
  });
});

describe('pluma caligráfica', () => {
  it('es fina en paralelo a la plumilla y ancha en perpendicular', () => {
    const width = (points: Triple[]) => {
      const outline = calligraphyOutline(points, 10);
      const xs = outline.map((p) => p[0]);
      const ys = outline.map((p) => p[1]);
      return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    };
    // Recta a −45° (paralela a la plumilla) frente a +45° (perpendicular).
    const parallel = calligraphyOutline([[0, 0, 1], [10, -10, 1]], 10);
    const perpendicular = calligraphyOutline([[0, 0, 1], [10, 10, 1]], 10);
    const area = (poly: [number, number][]) =>
      Math.abs(poly.reduce((acc, [x, y], i) => {
        const [nx, ny] = poly[(i + 1) % poly.length];
        return acc + x * ny - nx * y;
      }, 0)) / 2;
    expect(area(parallel)).toBeLessThan(area(perpendicular));
    expect(width([[0, 0, 1]]).w).toBeGreaterThan(0);
  });
});

describe('isDrawTool', () => {
  it('acepta las herramientas de la pestaña Dibujar', () => {
    for (const t of ['pen', 'pencil', 'calligraphy', 'marker', 'highlighter', 'eraser-stroke', 'eraser-area', 'lasso']) {
      expect(isDrawTool(t)).toBe(true);
    }
  });

  it('rechaza valores de otras versiones o corruptos (dejaban el lápiz sin dibujar)', () => {
    for (const t of ['eraser', 'select', '', 'toString', 'constructor', 3, null, undefined, {}]) {
      expect(isDrawTool(t)).toBe(false);
    }
  });
});
