import { describe, expect, it } from 'vitest';
import { clamp, isTap, MAX_SPEED, momentumStep, PAN_SLOP_PX, pushSample, releaseVelocity, TAP_MAX_MS, type PanSample } from './pan';

function samples(points: [t: number, x: number, y: number][]): PanSample[] {
  const out: PanSample[] = [];
  for (const [t, x, y] of points) pushSample(out, { t, x, y });
  return out;
}

describe('isTap', () => {
  it('un toque corto y quieto es un toque', () => {
    expect(isTap(0, 80)).toBe(true);
    expect(isTap(PAN_SLOP_PX - 1, TAP_MAX_MS)).toBe(true);
  });

  it('si el dedo se mueve, desplaza la hoja', () => {
    expect(isTap(PAN_SLOP_PX, 80)).toBe(false);
  });

  it('un contacto largo no es un toque', () => {
    expect(isTap(0, TAP_MAX_MS + 1)).toBe(false);
  });
});

describe('releaseVelocity', () => {
  it('el scroll va en sentido contrario al dedo', () => {
    // El dedo sube 100 px en 50 ms: la hoja baja (scrollTop crece) a 2 px/ms.
    const v = releaseVelocity(samples([[0, 0, 300], [25, 0, 250], [50, 0, 200]]), 55);
    expect(v.vx).toBeCloseTo(0);
    expect(v.vy).toBeCloseTo(2);
  });

  it('sin inercia si el dedo se quedó quieto antes de soltar', () => {
    expect(releaseVelocity(samples([[0, 0, 300], [50, 0, 200]]), 200)).toEqual({ vx: 0, vy: 0 });
  });

  it('sin inercia con una sola muestra', () => {
    expect(releaseVelocity(samples([[0, 10, 10]]), 0)).toEqual({ vx: 0, vy: 0 });
  });

  it('solo cuentan las muestras recientes', () => {
    // Un arrastre lento seguido de un tirón rápido: manda el tirón.
    const v = releaseVelocity(samples([[0, 0, 1000], [400, 0, 990], [450, 0, 890], [500, 0, 790]]), 505);
    expect(v.vy).toBeCloseTo(2);
  });

  it('la velocidad tiene tope', () => {
    const v = releaseVelocity(samples([[0, 0, 5000], [10, 0, 0]]), 10);
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(MAX_SPEED);
  });
});

describe('momentumStep', () => {
  it('frena hasta detenerse', () => {
    let v = { vx: 0, vy: 3 };
    let total = 0;
    let frames = 0;
    for (; frames < 1000; frames++) {
      const r = momentumStep(v, 16);
      total += r.dy;
      v = r.v;
      if (r.done) break;
    }
    expect(frames).toBeLessThan(1000);
    expect(total).toBeGreaterThan(0);
  });
});

describe('clamp', () => {
  it('limita al rango', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it('con un máximo negativo (nada que desplazar) devuelve el mínimo', () => {
    expect(clamp(5, 0, -3)).toBe(0);
  });
});
