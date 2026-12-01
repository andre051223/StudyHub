import { describe, it, expect } from 'vitest';
import { MAX_CANVAS_PIXELS, isWholePage, nextWindow, renderWindow, windowCovers, type RenderWindow } from './viewport';

const SMALL = { width: 960, height: 1358 };
const HUGE = { width: 4800, height: 6790 };
/** Vista de una tablet a zoom 1: 1280 × 800 unidades lógicas, desde (x, y). */
const view = (x: number, y: number, w = 1280, h = 800) => ({ minX: x, minY: y, maxX: x + w, maxY: y + h });

function px(w: RenderWindow) {
  return w.width * w.height * w.resolution * w.resolution;
}

describe('renderWindow', () => {
  it('una hoja normal cabe entera con la resolución pedida (como antes)', () => {
    const w = renderWindow(view(0, 0), SMALL, 2);
    expect(isWholePage(w, SMALL)).toBe(true);
    expect(w.resolution).toBe(2);
  });

  it('una hoja de 4800 × 6790 conserva la nitidez de la tablet (densidad 2)', () => {
    const w = renderWindow(view(1000, 2000), HUGE, 2);
    expect(w.resolution).toBe(2);
    expect(isWholePage(w, HUGE)).toBe(false);
    expect(px(w)).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  });

  it('la ventana cubre lo visible con margen y no sale de la hoja', () => {
    const w = renderWindow(view(1000, 2000), HUGE, 2);
    expect(w.x).toBeLessThan(1000);
    expect(w.y).toBeLessThan(2000);
    expect(w.x + w.width).toBeGreaterThan(2280);
    expect(w.y + w.height).toBeGreaterThan(2800);
    expect(windowCovers(w, view(1000, 2000), HUGE)).toBe(true);
  });

  it('en la esquina, la ventana se recorta a la hoja', () => {
    const w = renderWindow(view(-200, -100), HUGE, 2);
    expect(w.x).toBe(0);
    expect(w.y).toBe(0);
  });

  it('una página larga de 960 de ancho (que ya se veía borrosa) recupera la nitidez', () => {
    const tall = { width: 960, height: 8000 };
    const w = renderWindow(view(0, 4000, 960, 800), tall, 2.5);
    expect(w.resolution).toBe(2.5);
    expect(px(w)).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  });

  it('si el margen no cabe, se reduce el margen y no la resolución', () => {
    // Vista grande a mucho zoom: lo visible cabe, pero no con el margen completo.
    const w = renderWindow(view(1000, 1000, 1500, 1000), HUGE, 3);
    expect(w.resolution).toBe(3);
    expect(px(w)).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
    expect(windowCovers(w, view(1000, 1000, 1500, 1000), HUGE)).toBe(true);
  });

  it('solo si ni lo visible cabe se rebaja la resolución', () => {
    const w = renderWindow(view(0, 0, 4000, 4000), HUGE, 2);
    expect(w.resolution).toBeLessThan(2);
    expect(px(w)).toBeLessThanOrEqual(MAX_CANVAS_PIXELS * 1.01);
  });

  it('con la hoja fuera de la vista, una ventana mínima', () => {
    const w = renderWindow(view(0, 9000), HUGE, 2);
    expect(w.width * w.height).toBeLessThanOrEqual(4);
  });
});

describe('nextWindow', () => {
  it('sin ventana, crea una', () => {
    expect(nextWindow(null, view(0, 0), HUGE, 2)).not.toBeNull();
  });

  it('desplazar dentro de la ventana no repinta', () => {
    const w = renderWindow(view(1000, 2000), HUGE, 2);
    expect(nextWindow(w, view(1100, 2100), HUGE, 2)).toBeNull();
  });

  it('salir de la ventana la recoloca', () => {
    const w = renderWindow(view(1000, 2000), HUGE, 2);
    const next = nextWindow(w, view(1000, 3500), HUGE, 2);
    expect(next).not.toBeNull();
    expect(windowCovers(next!, view(1000, 3500), HUGE)).toBe(true);
  });

  it('un zoom confirmado (otra resolución) repinta', () => {
    const w = renderWindow(view(1000, 2000), HUGE, 2);
    expect(nextWindow(w, view(1000, 2000), HUGE, 3)).not.toBeNull();
  });

  it('una hoja que crece pero sigue cabiendo entera se repinta entera', () => {
    const w = renderWindow(view(0, 0), SMALL, 2);
    const grown = { width: 1920, height: 1358 };
    const next = nextWindow(w, view(0, 0), grown, 2);
    expect(next && isWholePage(next, grown)).toBe(true);
  });

  it('hoja entera sin cambios: nada que hacer', () => {
    const w = renderWindow(view(0, 0), SMALL, 2);
    expect(nextWindow(w, view(0, 300), SMALL, 2)).toBeNull();
  });
});
