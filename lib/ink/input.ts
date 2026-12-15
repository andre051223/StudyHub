/**
 * Modo de entrada de una página, independiente de la pestaña de la cinta.
 *
 * | Modo   | Lápiz          | Dedo (1)                       | Ratón              |
 * |--------|----------------|--------------------------------|--------------------|
 * | auto   | dibuja         | desplaza; un toque: cursor     | escribe/selecciona |
 * | draw   | dibuja         | solo desplaza (sin teclado)¹   | dibuja             |
 * | text   | cursor/selecc. | desplaza; un toque: cursor     | escribe/selecciona |
 *
 * ¹ Salvo con «Dibujar con el dedo» activado (para tablets sin lápiz).
 *
 * Con dos dedos, en cualquier modo, se desplaza y se pellizca para el zoom.
 * Mientras se coloca una forma («Insertar › Formas»), cualquier puntero la
 * dibuja, también en «Solo dibujo».
 *
 * Sobre una forma o una gráfica, en «Lápiz y teclado» el lápiz escribe encima
 * (anotar una gráfica es lo normal); solo manipula el objeto si ya está
 * seleccionado. Dedo y ratón lo seleccionan y lo mueven. En «Solo dibujo» los
 * objetos no reciben punteros: el lápiz siempre dibuja y el dedo siempre
 * desplaza; los selecciona un toque corto con el dedo o el lazo (NotePage,
 * `handleTap` y `selectInk`).
 */
export type InputMode = 'auto' | 'draw' | 'text';

export const INPUT_MODES: readonly InputMode[] = ['auto', 'draw', 'text'];

/**
 * Qué hace un `pointerdown` sobre la página. `scroll`: nada propio de la
 * página; el navegador desplaza (no se coloca el cursor ni sale el teclado).
 */
export type PointerRoute = 'ink' | 'eraser' | 'text' | 'gesture' | 'object' | 'scroll';

/**
 * `touch-action` de la hoja. Mientras el lápiz puede dibujar, `none`: el
 * navegador no desplaza con ningún puntero (tampoco con el lápiz, aunque sus
 * eventos táctiles lleguen como no cancelables) y al dedo lo desplaza la
 * propia página (`lib/ink/pan.ts`). En «Solo texto» nada dibuja y el
 * desplazamiento es el nativo.
 */
export function pageTouchAction(mode: InputMode): 'none' | 'pan-x pan-y' {
  return mode === 'text' ? 'pan-x pan-y' : 'none';
}

/** Botón lateral del lápiz (`buttons & 2`) y extremo borrador (`buttons & 32`). */
const PEN_BARREL = 2;
const PEN_ERASER = 32;

export function isInputMode(v: unknown): v is InputMode {
  return v === 'auto' || v === 'draw' || v === 'text';
}

/** Siguiente modo, para el atajo Alt+M. */
export function nextInputMode(mode: InputMode): InputMode {
  return INPUT_MODES[(INPUT_MODES.indexOf(mode) + 1) % INPUT_MODES.length];
}

export function routePointer(args: {
  inputMode: InputMode;
  /** 'pen' | 'touch' | 'mouse' (o cualquier otro valor que informe el navegador). */
  pointerType: string;
  /** `e.buttons`. */
  buttons: number;
  /** El destino está dentro de [data-canvas-object]. */
  onObject: boolean;
  /** Ese objeto es el seleccionado (o es uno de sus controladores). */
  objectSelected?: boolean;
  /** Dedos ya apoyados antes de este. */
  activeTouches: number;
  /** Se está colocando una forma nueva. */
  placing?: boolean;
  /** «Dibujar con el dedo»: en «Solo dibujo» el dedo también dibuja. */
  touchDraws?: boolean;
}): PointerRoute {
  const { inputMode, pointerType, buttons, onObject, objectSelected = false, activeTouches, placing = false, touchDraws = false } = args;

  if (pointerType === 'touch' && activeTouches > 0) return 'gesture';
  // Colocar una forma va antes que el borrador del lápiz: al apoyar el S Pen
  // es fácil rozar el botón lateral, y la forma no debe convertirse en borrado.
  if (placing) return 'object';
  if (pointerType === 'pen' && inputMode !== 'text' && (buttons & PEN_BARREL || buttons & PEN_ERASER)) return 'eraser';
  if (onObject && (pointerType !== 'pen' || inputMode === 'text' || objectSelected)) return 'object';

  switch (inputMode) {
    case 'draw':
      return pointerType === 'touch' && !touchDraws ? 'scroll' : 'ink';
    case 'auto':
      return pointerType === 'pen' ? 'ink' : 'text';
    case 'text':
      return 'text';
  }
}
