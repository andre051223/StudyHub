import { describe, expect, it } from 'vitest';
import { compileExpression, sampleFunction, MAX_EXPRESSION_LENGTH } from './expression';

function evaluate(src: string, x = 0): number {
  const r = compileExpression(src);
  if (!r.ok) throw new Error(r.error);
  return r.fn(x);
}

function error(src: string): string {
  const r = compileExpression(src);
  if (r.ok) throw new Error(`Se esperaba error en «${src}»`);
  return r.error;
}

describe('compileExpression: aritmética', () => {
  it('respeta la precedencia y los paréntesis', () => {
    expect(evaluate('1 + 2 * 3')).toBe(7);
    expect(evaluate('(1 + 2) * 3')).toBe(9);
    expect(evaluate('10 - 4 - 3')).toBe(3);
    expect(evaluate('12 / 3 / 2')).toBe(2);
  });

  it('la potencia es asociativa por la derecha y va antes que el signo', () => {
    expect(evaluate('2^3^2')).toBe(512);
    expect(evaluate('-x^2', 3)).toBe(-9);
    expect(evaluate('2^-1')).toBe(0.5);
    expect(evaluate('x²', 4)).toBe(16);
    expect(evaluate('x³', 2)).toBe(8);
  });

  it('admite los símbolos tipográficos', () => {
    expect(evaluate('6 × 2 ÷ 3 − 1')).toBe(3);
    expect(evaluate('2·x', 5)).toBe(10);
  });

  it('acepta coma o punto decimal', () => {
    expect(evaluate('0,5 + 0.25')).toBe(0.75);
  });
});

describe('compileExpression: multiplicación implícita', () => {
  it('entre número, x, funciones y paréntesis', () => {
    expect(evaluate('2x', 3)).toBe(6);
    expect(evaluate('3x^2', 2)).toBe(12);
    expect(evaluate('(x+1)(x-1)', 3)).toBe(8);
    expect(evaluate('2pi')).toBeCloseTo(2 * Math.PI);
    expect(evaluate('x(x+1)', 2)).toBe(6);
    expect(evaluate('2sin(x)', Math.PI / 2)).toBeCloseTo(2);
    expect(evaluate('xsin(x)', Math.PI / 2)).toBeCloseTo(Math.PI / 2);
  });
});

describe('compileExpression: funciones y constantes', () => {
  it('evalúa las funciones de la lista', () => {
    expect(evaluate('sqrt(16)')).toBe(4);
    expect(evaluate('sen(0)')).toBe(0);
    expect(evaluate('ln(e)')).toBeCloseTo(1);
    expect(evaluate('log(1000)')).toBeCloseTo(3);
    expect(evaluate('abs(-3)')).toBe(3);
    expect(evaluate('|x - 5|', 2)).toBe(3);
    expect(evaluate('cos(pi)')).toBeCloseTo(-1);
    expect(evaluate('π')).toBeCloseTo(Math.PI);
  });

  it('quita el prefijo y = o f(x) =', () => {
    expect(evaluate('y = x + 1', 1)).toBe(2);
    expect(evaluate('f(x) = 2x', 4)).toBe(8);
  });

  it('devuelve NaN fuera del dominio, sin lanzar', () => {
    expect(evaluate('sqrt(x)', -1)).toBeNaN();
    expect(evaluate('1/x', 0)).toBe(Infinity);
  });
});

describe('compileExpression: seguridad y errores', () => {
  it('rechaza todo lo que no sea matemática', () => {
    expect(error('alert(1)')).toMatch(/No conozco/);
    expect(error('constructor')).toMatch(/No conozco/);
    expect(error('x; fetch()')).toMatch(/no permitido/);
    expect(error('process.exit()')).toMatch(/No conozco/);
    expect(error('"x"')).toMatch(/no permitido/);
    expect(error('x[0]')).toMatch(/no permitido/);
  });

  it('explica los errores de sintaxis en español', () => {
    expect(error('')).toMatch(/Escribe una expresión/);
    expect(error('(x + 1')).toMatch(/cerrar un paréntesis/);
    expect(error('x + 1)')).toMatch(/Sobra un paréntesis/);
    expect(error('x +')).toMatch(/Falta/);
    expect(error('sin x')).toMatch(/paréntesis/);
    expect(error('1..2')).toMatch(/Número mal escrito/);
  });

  it('limita la longitud y el anidamiento', () => {
    expect(error('x+'.repeat(MAX_EXPRESSION_LENGTH))).toMatch(/Máximo/);
    expect(error('('.repeat(60) + 'x' + ')'.repeat(60))).toMatch(/anidada/);
  });
});

describe('sampleFunction', () => {
  it('una recta da un solo tramo de principio a fin', () => {
    const r = compileExpression('2x');
    if (!r.ok) throw new Error();
    const segs = sampleFunction(r.fn, -5, 5, -10, 10, 10);
    expect(segs).toHaveLength(1);
    expect(segs[0][0]).toEqual([-5, -10]);
    expect(segs[0][10]).toEqual([5, 10]);
  });

  it('corta en la asíntota de 1/x en vez de unir los dos lados', () => {
    const r = compileExpression('1/x');
    if (!r.ok) throw new Error();
    const segs = sampleFunction(r.fn, -1, 1, -5, 5, 201);
    expect(segs.length).toBeGreaterThanOrEqual(2);
    expect(segs[0].every(([x]) => x < 0)).toBe(true);
    expect(segs[segs.length - 1].every(([x]) => x > 0)).toBe(true);
  });

  it('corta donde la función no está definida', () => {
    const r = compileExpression('sqrt(x)');
    if (!r.ok) throw new Error();
    const segs = sampleFunction(r.fn, -4, 4, 0, 3, 8);
    expect(segs).toHaveLength(1);
    expect(segs[0].every(([x]) => x >= 0)).toBe(true);
  });
});
