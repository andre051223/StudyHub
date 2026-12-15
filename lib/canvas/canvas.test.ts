import { describe, expect, it } from 'vitest';
import type { CanvasObject } from '../types';
import { flattenTriples, type Triple } from '../ink/points';
import { recognizeShape } from '../ink/recognize';
import { mergeById } from '../ink/merge';
import {
  MAX_CHART_ROWS,
  createCartesian,
  createChart,
  createShape,
  createImage,
  imageBox,
  isValidImageSrc,
  normalizeCartesianData,
  normalizeObject,
  normalizeObjectList,
  objectsSearchText,
} from './objects';
import {
  eraseObjects,
  lineEndpoints,
  lineFromEndpoints,
  normalizeRotation,
  objectBounds,
  objectCenter,
  objectAtPoint,
  objectHitTest,
  objectInLasso,
  resizeObject,
  rotatePoint,
  rotationToward,
  scaleObject,
  translateObject,
} from './transform';
import { arrowHeadPath, dashArray, shapePath, textArea } from './shapes';

const rect = (over: Partial<CanvasObject> = {}): CanvasObject =>
  ({ ...createShape('rect', { x: 100, y: 100, width: 200, height: 100 }), id: 'r', ...over }) as CanvasObject;

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 0);
  expect(a.y).toBeCloseTo(b.y, 0);
};

describe('objetos: validación', () => {
  it('conserva un objeto válido de cada tipo', () => {
    const list = [rect(), createChart({ x: 400, y: 400 }), createCartesian({ x: 300, y: 300 }, true)];
    const back = normalizeObjectList(JSON.parse(JSON.stringify(list)));
    expect(back).toHaveLength(3);
    expect(back.map((o) => o.type)).toEqual(['shape', 'chart', 'cartesian']);
  });

  it('descarta lo que no entiende sin romper el resto', () => {
    const list = normalizeObjectList([
      null,
      { id: 'x', type: 'video', x: 0, y: 0, width: 1, height: 1, data: {} },
      { id: 'y', type: 'shape', x: 'a', y: 0, width: 1, height: 1, data: { kind: 'rect' } },
      { id: 'z', type: 'shape', x: 0, y: 0, width: 10, height: 10, data: { kind: 'hexágono' } },
      rect(),
    ]);
    expect(list.map((o) => o.id)).toEqual(['r']);
  });

  it('corrige colores, grosores y estilos inválidos', () => {
    const o = normalizeObject({ ...rect(), data: { kind: 'rect', stroke: 'red', fill: 'azul', strokeWidth: 999, lineStyle: 'ondulada' } });
    expect(o?.type).toBe('shape');
    if (o?.type !== 'shape') return;
    expect(o.data.stroke).toBe('#1a1a1a');
    expect(o.data.fill).toBeNull();
    expect(o.data.strokeWidth).toBe(24);
    expect(o.data.lineStyle).toBe('solid');
  });

  it('las líneas siempre tienen alto 0', () => {
    const o = normalizeObject({ ...createShape('arrow', { x: 0, y: 0, width: 100, height: 40 }), height: 40 });
    expect(o?.height).toBe(0);
  });

  it('limita la gráfica a 12 filas y ajusta los valores a las series', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ label: `F${i}`, values: [i, 'x', 3] }));
    const o = normalizeObject({ ...createChart({ x: 0, y: 0 }), data: { chartType: 'pie', series: [{ name: 'A', color: '#000000' }], rows } });
    if (o?.type !== 'chart') throw new Error();
    expect(o.data.rows).toHaveLength(MAX_CHART_ROWS);
    expect(o.data.rows[1].values).toEqual([1]);
    expect(o.data.chartType).toBe('pie');
  });

  it('el plano exige mínimo < máximo y una cuadrícula razonable', () => {
    const d = normalizeCartesianData({ xMin: 5, xMax: -5, yMin: 0, yMax: 1000, xStep: 0, yStep: 0.0001 });
    expect(d.xMin).toBeLessThan(d.xMax);
    expect(d.yStep).toBeGreaterThanOrEqual(10);
  });
});

describe('objetos: texto para la búsqueda', () => {
  it('reúne el texto de formas, gráficas y funciones', () => {
    const shape = createShape('callout', { x: 0, y: 0, width: 10, height: 10 }, { text: 'Fotosíntesis' });
    const chart = createChart({ x: 0, y: 0 });
    const plane = createCartesian({ x: 0, y: 0 }, true);
    const text = objectsSearchText([shape, chart, plane, rect()]);
    expect(text).toContain('Fotosíntesis');
    expect(text).toContain('Gráfica');
    expect(text).toContain('Serie 1');
    expect(text).toContain('y = x^2/4 - 3');
  });
});

describe('geometría: rotación', () => {
  it('gira en sentido horario con y hacia abajo', () => {
    close(rotatePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 90), { x: 0, y: 10 });
  });

  it('normaliza el ángulo a (−180, 180]', () => {
    expect(normalizeRotation(270)).toBe(-90);
    expect(normalizeRotation(-180)).toBe(180);
    expect(normalizeRotation(540)).toBe(180);
  });

  it('el controlador de giro sobre el objeto da 0° y a la derecha 90°', () => {
    const o = rect();
    const c = objectCenter(o);
    expect(rotationToward(o, { x: c.x, y: c.y - 100 })).toBe(0);
    expect(rotationToward(o, { x: c.x + 100, y: c.y })).toBe(90);
    expect(rotationToward(o, { x: c.x + 100, y: c.y - 8 })).toBeCloseTo(85.4, 0);
    expect(rotationToward(o, { x: c.x + 100, y: c.y - 8 }, true)).toBe(90);
  });

  it('la caja de un objeto girado 90° intercambia ancho y alto', () => {
    const b = objectBounds(rect({ rotation: 90 }));
    expect(b.maxX - b.minX).toBeCloseTo(100 + 2, 0);
    expect(b.maxY - b.minY).toBeCloseTo(200 + 2, 0);
  });
});

describe('geometría: redimensionar', () => {
  it('la esquina opuesta queda fija sin rotación', () => {
    const r = resizeObject(rect(), 'se', { x: 400, y: 300 });
    expect(r).toEqual({ x: 100, y: 100, width: 300, height: 200 });
  });

  it('el lado opuesto queda fijo y el otro eje no cambia', () => {
    const r = resizeObject(rect(), 'w', { x: 50, y: 999 });
    expect(r).toEqual({ x: 50, y: 100, width: 250, height: 100 });
  });

  it('con rotación la esquina opuesta sigue en el mismo punto de la página', () => {
    const o = rect({ rotation: 30 });
    const fixedBefore = rotatePoint({ x: o.x, y: o.y }, objectCenter(o), 30); // nw
    const r = resizeObject(o, 'se', { x: 500, y: 400 });
    const next = { ...o, ...r };
    const fixedAfter = rotatePoint({ x: next.x, y: next.y }, objectCenter(next), 30);
    close(fixedAfter, fixedBefore);
  });

  it('no baja del tamaño mínimo ni se da la vuelta', () => {
    const r = resizeObject(rect(), 'se', { x: 0, y: 0 });
    expect(r.width).toBe(16);
    expect(r.height).toBe(16);
  });

  it('conserva la proporción si se pide', () => {
    const r = resizeObject(rect(), 'se', { x: 500, y: 150 }, true);
    expect(r.width / r.height).toBeCloseTo(2);
  });
});

describe('geometría: líneas', () => {
  it('ida y vuelta entre extremos y caja', () => {
    const box = lineFromEndpoints({ x: 10, y: 10 }, { x: 110, y: 110 });
    expect(box.rotation).toBe(45);
    expect(box.height).toBe(0);
    const line = { ...createShape('line', box), ...box };
    const [a, b] = lineEndpoints(line);
    close(a, { x: 10, y: 10 });
    close(b, { x: 110, y: 110 });
  });
});

describe('geometría: lazo, mover y escalar', () => {
  it('el lazo selecciona por el centro', () => {
    const poly = [0, 0, 300, 0, 300, 300, 0, 300];
    expect(objectInLasso(rect(), poly)).toBe(true);
    expect(objectInLasso(rect({ x: 400 }), poly)).toBe(false);
  });

  it('mover y escalar alrededor de un origen', () => {
    expect(translateObject(rect(), 10, -5)).toMatchObject({ x: 110, y: 95 });
    const s = scaleObject(rect(), 2, 100, 100);
    expect(s).toMatchObject({ x: 100, y: 100, width: 400, height: 200 });
    if (s.type === 'shape') expect(s.data.strokeWidth).toBe(4);
  });

  it('dos pestañas que cambian objetos distintos no se pisan', () => {
    const a = rect({ id: 'a' });
    const b = rect({ id: 'b' });
    const local = [translateObject(a, 5, 0), b];
    const remote = [a, translateObject(b, 0, 5)];
    const merged = mergeById([a, b], local, remote);
    expect(merged.find((o) => o.id === 'a')?.x).toBe(105);
    expect(merged.find((o) => o.id === 'b')?.y).toBe(105);
  });
});

describe('formas: trazados SVG', () => {
  it('cada forma da un trazado dentro de su caja', () => {
    for (const kind of ['rect', 'rounded-rect', 'ellipse', 'triangle', 'diamond', 'star', 'callout'] as const) {
      const d = shapePath(kind, 200, 100);
      expect(d.startsWith('M')).toBe(true);
      const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
      expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...nums)).toBeLessThanOrEqual(200);
    }
  });

  it('la punta de flecha crece con el grosor', () => {
    expect(arrowHeadPath(100, 0, 2)).not.toBe(arrowHeadPath(100, 0, 6));
  });

  it('el estilo de línea da el patrón de guiones', () => {
    expect(dashArray('solid', 2)).toBeUndefined();
    expect(dashArray('dashed', 2)).toBe('8 6');
    expect(dashArray('dotted', 2)).toBe('0 4');
  });

  it('el texto del triángulo queda dentro de la parte ancha', () => {
    const t = textArea('triangle', 100, 100);
    expect(t.y).toBeGreaterThan(30);
  });
});

// ── Reconocimiento de formas a mano alzada ─────────────────────

function path(pts: [number, number][], wobble = 0): number[] {
  const triples: Triple[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 4));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const w = wobble ? Math.sin((i * steps + s) * 1.7) * wobble : 0;
      triples.push([ax + (bx - ax) * t + w, ay + (by - ay) * t - w, 0.5]);
    }
  }
  triples.push([...pts[pts.length - 1], 0.5]);
  return flattenTriples(triples);
}

function circle(cx: number, cy: number, rx: number, ry: number, wobble = 0, closeGap = 0): number[] {
  const t: Triple[] = [];
  const n = 120;
  for (let i = 0; i <= n - closeGap; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = 1 + Math.sin(i * 0.9) * wobble;
    t.push([cx + Math.cos(a) * rx * w, cy + Math.sin(a) * ry * w, 0.5]);
  }
  return flattenTriples(t);
}

describe('reconocimiento de formas', () => {
  it('una recta con algo de temblor es una línea', () => {
    const r = recognizeShape(path([[10, 10], [300, 60]], 1.5));
    expect(r?.kind).toBe('line');
    expect(r?.from?.x).toBeCloseTo(10, 0);
    expect(r?.to?.x).toBeCloseTo(300, 0);
  });

  it('un rectángulo cerrado a mano', () => {
    const r = recognizeShape(path([[100, 100], [300, 102], [298, 220], [102, 218], [101, 104]], 1.5));
    expect(r?.kind).toBe('rect');
    expect(r?.rotation).toBe(0);
    expect(r?.width).toBeGreaterThan(190);
  });

  it('un rectángulo inclinado conserva su giro', () => {
    const c = { x: 200, y: 200 };
    const corners = ([[100, 150], [300, 150], [300, 250], [100, 250], [100, 150]] as [number, number][]).map(([x, y]) => {
      const p = rotatePoint({ x, y }, c, 30);
      return [p.x, p.y] as [number, number];
    });
    const r = recognizeShape(path(corners));
    expect(r?.kind).toBe('rect');
    expect(Math.abs(r!.rotation)).toBeGreaterThan(20);
  });

  it('un triángulo con el vértice arriba y otro con el vértice abajo', () => {
    expect(recognizeShape(path([[200, 50], [320, 250], [80, 250], [198, 54]], 1))).toMatchObject({ kind: 'triangle', rotation: 0 });
    expect(recognizeShape(path([[80, 50], [320, 50], [200, 250], [82, 54]], 1))).toMatchObject({ kind: 'triangle', rotation: 180 });
  });

  it('una elipse aunque quede un poco abierta', () => {
    expect(recognizeShape(circle(200, 200, 120, 70, 0.03, 6))?.kind).toBe('ellipse');
  });

  it('no convierte garabatos, trazos abiertos ni puntos', () => {
    expect(recognizeShape(path([[0, 0], [100, 100], [200, 0], [300, 100]]))).toBeNull(); // zigzag abierto
    expect(recognizeShape(path([[0, 0], [5, 5], [10, 0]]))).toBeNull(); // demasiado pequeño
    expect(recognizeShape(flattenTriples([[0, 0, 0.5]]))).toBeNull();
  });
});

describe('color de las formas nuevas', () => {
  const box = { x: 0, y: 0, width: 100, height: 60 };
  const dataOf = (o: CanvasObject | null) => {
    if (o?.type !== 'shape') throw new Error('se esperaba una forma');
    return o.data;
  };

  it('nace con el borde y el relleno elegidos, y el texto del color del borde', () => {
    const d = dataOf(createShape('rect', box, { stroke: '#dc2626', fill: '#facc15' }));
    expect(d).toMatchObject({ stroke: '#dc2626', fill: '#facc15', textColor: '#dc2626' });
  });

  it('respeta un color de texto propio', () => {
    expect(dataOf(createShape('rect', box, { stroke: '#dc2626', textColor: '#2563eb' })).textColor).toBe('#2563eb');
  });

  it('sin estilo, usa los valores por defecto', () => {
    expect(dataOf(createShape('rect', box))).toMatchObject({ stroke: '#1a1a1a', fill: null, textColor: '#1a1a1a' });
  });

  it('un color no válido vuelve al valor por defecto', () => {
    const bad = { kind: 'rect', stroke: 'red', fill: '#12', textColor: 7 };
    expect(dataOf(normalizeObject({ ...rect(), data: bad }))).toMatchObject({ stroke: '#1a1a1a', fill: null, textColor: '#1a1a1a' });
    // El texto sin color válido toma el del borde.
    expect(dataOf(normalizeObject({ ...rect(), data: { ...bad, stroke: '#dc2626' } })).textColor).toBe('#dc2626');
  });
});

describe('objectAtPoint (toque en «Solo dibujo»)', () => {
  const shape = (id: string, x: number, size: number, style = {}): CanvasObject =>
    ({ ...createShape('rect', { x, y: x, width: size, height: size }, style), id }) as CanvasObject;
  const idAt = (list: CanvasObject[], x: number, y: number) => objectAtPoint(list, x, y, 8)?.id ?? null;

  it('encuentra la forma por su borde y por dentro, aunque no tenga relleno', () => {
    expect(idAt([shape('a', 100, 200)], 100, 200)).toBe('a');
    expect(idAt([shape('a', 100, 200)], 200, 200)).toBe('a');
  });

  it('en el papel vacío no hay nada', () => {
    expect(idAt([shape('a', 100, 200)], 400, 400)).toBeNull();
    expect(idAt([], 10, 10)).toBeNull();
  });

  it('con dos superpuestas manda la de arriba', () => {
    const fill = { fill: '#facc15' };
    expect(idAt([shape('abajo', 100, 200, fill), shape('arriba', 150, 200, fill)], 200, 200)).toBe('arriba');
  });

  it('un recuadro vacío no tapa lo que contiene', () => {
    const big = shape('marco', 0, 500);
    expect(idAt([shape('rellena', 100, 100, { fill: '#facc15' }), big], 150, 150)).toBe('rellena');
    expect(idAt([shape('vacía', 100, 100), big], 150, 150)).toBe('vacía');
    expect(idAt([shape('vacía', 100, 100), big], 400, 400)).toBe('marco');
  });

  it('una línea se toca cerca del trazo', () => {
    const line = { ...createShape('line', { x: 0, y: 50, width: 100, height: 0 }), id: 'l' } as CanvasObject;
    expect(idAt([line], 50, 55)).toBe('l');
    expect(idAt([line], 50, 80)).toBeNull();
  });

  it('gráficas e imágenes, por su caja y con la rotación', () => {
    const chart = { ...createChart({ x: 300, y: 300 }), id: 'g' } as CanvasObject; // 480 × 320
    expect(idAt([chart], 520, 300)).toBe('g');
    expect(idAt([{ ...chart, rotation: 90 } as CanvasObject], 520, 300)).toBeNull();
  });
});

describe('borrador sobre formas', () => {
  it('borra un rectángulo al tocar su contorno', () => {
    const o = rect();
    expect(objectHitTest(o, 100, 150, 5)).toBe(true);
    expect(objectHitTest(o, 200, 203, 5)).toBe(true);
  });

  it('no borra un rectángulo sin relleno al borrar dentro de él', () => {
    expect(objectHitTest(rect(), 200, 150, 8)).toBe(false);
  });

  it('borra una forma con relleno al tocar su interior', () => {
    const o = rect();
    const filled = { ...o, data: { ...(o.type === 'shape' ? o.data : ({} as never)), fill: '#ff0000' } } as CanvasObject;
    expect(objectHitTest(filled, 200, 150, 8)).toBe(true);
  });

  it('tiene en cuenta la rotación', () => {
    // Rectángulo 200×100 centrado en (200, 150) girado 90°: su lado izquierdo
    // queda arriba, en y = 50.
    const o = rect({ rotation: 90 });
    expect(objectHitTest(o, 200, 50, 4)).toBe(true);
    expect(objectHitTest(o, 100, 150, 4)).toBe(false);
  });

  it('borra una línea al tocar el segmento', () => {
    const line = { ...createShape('line', { x: 0, y: 50, width: 100, height: 0 }), id: 'l' } as CanvasObject;
    expect(objectHitTest(line, 50, 53, 4)).toBe(true);
    expect(objectHitTest(line, 50, 80, 4)).toBe(false);
  });

  it('no borra gráficas ni planos', () => {
    const chart = createChart({ x: 200, y: 200 });
    const b = objectBounds(chart);
    expect(objectHitTest(chart, b.minX, b.minY, 10)).toBe(false);
  });

  it('eraseObjects devuelve la misma lista si no toca nada', () => {
    const list = [rect()];
    const res = eraseObjects(list, 600, 600, 10);
    expect(res.changed).toBe(false);
    expect(res.objects).toBe(list);
    expect(eraseObjects(list, 100, 150, 5)).toEqual({ objects: [], changed: true });
  });
});

describe('imágenes flotantes', () => {
  it('entran con su proporción y sin pasar del tamaño máximo', () => {
    const big = imageBox({ x: 500, y: 400 }, 2000, 1000);
    expect(big.width).toBe(480);
    expect(big.height).toBe(240);
    expect(big.x + big.width / 2).toBe(500);
    const small = imageBox({ x: 100, y: 100 }, 120, 80);
    expect([small.width, small.height]).toEqual([120, 80]);
  });

  it('solo aceptan http(s) o data:image', () => {
    expect(isValidImageSrc('https://ejemplo.com/a.png')).toBe(true);
    expect(isValidImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isValidImageSrc('javascript:alert(1)')).toBe(false);
    expect(isValidImageSrc('blob:https://ejemplo.com/1')).toBe(false);
    expect(isValidImageSrc('data:text/html;base64,PGI+')).toBe(false);
  });

  it('se validan al llegar de la base y no las toca el borrador', () => {
    const img = createImage('https://ejemplo.com/a.png', { x: 200, y: 200 }, { width: 400, height: 300 }, 'Mapa');
    expect(normalizeObject(JSON.parse(JSON.stringify(img)))).toEqual(img);
    expect(normalizeObject({ ...img, data: { ...img.data, src: 'javascript:x' } })).toBeNull();
    expect(eraseObjects([img], 200, 200, 20).changed).toBe(false);
    expect(objectsSearchText([img])).toBe('Mapa');
  });

  it('las esquinas conservan la proporción al redimensionar', () => {
    const img = createImage('https://ejemplo.com/a.png', { x: 200, y: 200 }, { width: 400, height: 200 });
    const r = resizeObject(img, 'se', { x: img.x + 600, y: img.y + 50 }, true);
    expect(r.width / r.height).toBeCloseTo(2, 2);
  });
});
