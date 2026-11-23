import { describe, expect, it } from 'vitest';
import { nextInputMode, pageTouchAction, routePointer, type InputMode } from './input';

const route = (inputMode: InputMode, pointerType: string, extra: Partial<Parameters<typeof routePointer>[0]> = {}) =>
  routePointer({ inputMode, pointerType, buttons: 1, onObject: false, activeTouches: 0, ...extra });

describe('routePointer: tabla de modos', () => {
  // auto (Lápiz y teclado)
  it('auto · lápiz dibuja', () => expect(route('auto', 'pen')).toBe('ink'));
  it('auto · dedo desplaza y coloca el cursor', () => expect(route('auto', 'touch')).toBe('text'));
  it('auto · ratón escribe y selecciona', () => expect(route('auto', 'mouse')).toBe('text'));

  // draw (Solo dibujo)
  it('draw · lápiz dibuja', () => expect(route('draw', 'pen')).toBe('ink'));
  it('draw · dedo solo desplaza (no dibuja ni abre el teclado)', () => expect(route('draw', 'touch')).toBe('scroll'));
  it('draw · con «Dibujar con el dedo» el dedo dibuja', () =>
    expect(route('draw', 'touch', { touchDraws: true })).toBe('ink'));
  it('draw · ratón dibuja', () => expect(route('draw', 'mouse')).toBe('ink'));

  // text (Solo texto)
  it('text · lápiz coloca el cursor', () => expect(route('text', 'pen')).toBe('text'));
  it('text · dedo desplaza y coloca el cursor', () => expect(route('text', 'touch')).toBe('text'));
  it('text · ratón escribe y selecciona', () => expect(route('text', 'mouse')).toBe('text'));
});

describe('routePointer: reglas previas a la tabla', () => {
  it('botón lateral del lápiz borra en auto y en draw', () => {
    expect(route('auto', 'pen', { buttons: 1 | 2 })).toBe('eraser');
    expect(route('draw', 'pen', { buttons: 1 | 2 })).toBe('eraser');
  });

  it('extremo borrador del lápiz borra en auto y en draw', () => {
    expect(route('auto', 'pen', { buttons: 32 })).toBe('eraser');
    expect(route('draw', 'pen', { buttons: 32 })).toBe('eraser');
  });

  it('en solo texto el botón lateral no borra', () => {
    expect(route('text', 'pen', { buttons: 2 })).toBe('text');
  });

  it('el botón derecho del ratón no es borrador', () => {
    expect(route('auto', 'mouse', { buttons: 2 })).toBe('text');
  });

  it('sobre un objeto, dedo y ratón manipulan el objeto', () => {
    expect(route('auto', 'touch', { onObject: true })).toBe('object');
    expect(route('auto', 'mouse', { onObject: true })).toBe('object');
    expect(route('text', 'mouse', { onObject: true })).toBe('object');
  });

  it('en lápiz y teclado, el lápiz escribe encima de un objeto no seleccionado', () => {
    expect(route('auto', 'pen', { onObject: true })).toBe('ink');
  });

  it('el lápiz manipula el objeto seleccionado y sus controladores', () => {
    expect(route('auto', 'pen', { onObject: true, objectSelected: true })).toBe('object');
  });

  it('en solo texto, el lápiz manipula cualquier objeto', () => {
    expect(route('text', 'pen', { onObject: true })).toBe('object');
  });

  it('un segundo dedo es un gesto (zoom y desplazamiento)', () => {
    expect(route('draw', 'touch', { activeTouches: 1 })).toBe('gesture');
    expect(route('auto', 'touch', { activeTouches: 1 })).toBe('gesture');
    expect(route('text', 'touch', { activeTouches: 2 })).toBe('gesture');
  });

  it('al colocar una forma, cualquier puntero la dibuja en todos los modos', () => {
    expect(route('auto', 'pen', { placing: true })).toBe('object');
    expect(route('draw', 'pen', { placing: true })).toBe('object');
    expect(route('draw', 'touch', { placing: true })).toBe('object');
    expect(route('text', 'mouse', { placing: true })).toBe('object');
  });

  it('al colocar una forma, el botón lateral del S Pen no borra', () => {
    expect(route('draw', 'pen', { placing: true, buttons: 1 | 2 })).toBe('object');
    expect(route('auto', 'pen', { placing: true, buttons: 32 })).toBe('object');
  });

  it('al colocar una forma, un segundo dedo sigue siendo gesto', () => {
    expect(route('draw', 'touch', { placing: true, activeTouches: 1 })).toBe('gesture');
  });

  it('el lápiz no cuenta como segundo dedo', () => {
    expect(route('auto', 'pen', { activeTouches: 1 })).toBe('ink');
  });
});

describe('pageTouchAction', () => {
  it('mientras el lápiz puede dibujar, el navegador no desplaza la hoja con ningún puntero', () => {
    expect(pageTouchAction('auto')).toBe('none');
    expect(pageTouchAction('draw')).toBe('none');
  });

  it('en solo texto el desplazamiento es el nativo', () => {
    expect(pageTouchAction('text')).toBe('pan-x pan-y');
  });
});

describe('nextInputMode', () => {
  it('alterna los tres modos en ciclo', () => {
    expect(nextInputMode('auto')).toBe('draw');
    expect(nextInputMode('draw')).toBe('text');
    expect(nextInputMode('text')).toBe('auto');
  });
});
