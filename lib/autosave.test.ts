import { describe, expect, it } from 'vitest';
import { retryDelay, shouldSave, snapshotOf } from './autosave';

describe('snapshotOf', () => {
  it('el orden de las claves no altera la instantánea', () => {
    const a = snapshotOf({ title: 'Clase 1', tags: ['física'], content: { type: 'doc', content: [] } });
    const b = snapshotOf({ content: { content: [], type: 'doc' }, tags: ['física'], title: 'Clase 1' });
    expect(a).toBe(b);
  });

  it('ordena también las claves anidadas dentro de arrays', () => {
    const a = snapshotOf({ content: [{ type: 'text', text: 'hola', marks: [{ type: 'bold' }] }] });
    const b = snapshotOf({ content: [{ marks: [{ type: 'bold' }], text: 'hola', type: 'text' }] });
    expect(a).toBe(b);
  });

  it('el orden de los arrays sí cuenta', () => {
    expect(snapshotOf({ tags: ['a', 'b'] })).not.toBe(snapshotOf({ tags: ['b', 'a'] }));
  });

  it('ignora las claves con undefined, como JSON.stringify', () => {
    expect(snapshotOf({ a: 1, b: undefined })).toBe(snapshotOf({ a: 1 }));
  });
});

describe('shouldSave', () => {
  it('dos instantáneas iguales no generan guardado', () => {
    const s = snapshotOf({ title: 'Igual', tags: [] });
    expect(shouldSave(s, snapshotOf({ tags: [], title: 'Igual' }))).toBe(false);
  });

  it('una instantánea distinta sí genera guardado', () => {
    expect(shouldSave(snapshotOf({ title: 'A' }), snapshotOf({ title: 'B' }))).toBe(true);
  });

  it('sin instantánea guardada previa, se guarda', () => {
    expect(shouldSave(null, snapshotOf({ title: 'A' }))).toBe(true);
  });
});

describe('retryDelay', () => {
  it('crece 2 s, 4 s, 8 s, 16 s', () => {
    expect([0, 1, 2, 3].map(retryDelay)).toEqual([2000, 4000, 8000, 16000]);
  });

  it('respeta el tope de 30 s', () => {
    expect(retryDelay(4)).toBe(30000);
    expect(retryDelay(10)).toBe(30000);
    expect(retryDelay(1000)).toBe(30000);
  });

  it('trata valores raros como el primer intento', () => {
    expect(retryDelay(-3)).toBe(2000);
    expect(retryDelay(Number.NaN)).toBe(2000);
  });
});
