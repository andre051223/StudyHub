/**
 * Modo de entrada de una página, independiente de la pestaña de la cinta.
 *
 * | Modo   | Lápiz          | Dedo                          | Ratón              |
 * |--------|----------------|-------------------------------|--------------------|
 * | auto   | dibuja         | desplaza, zoom, cursor        | escribe/selecciona |
 * | draw   | dibuja         | dibuja (dos dedos: gesto)     | dibuja             |
 * | text   | cursor/selecc. | desplaza, cursor              | escribe/selecciona |
 *
 * En «auto» el lápiz dibuja y el teclado sigue escribiendo donde estaba el
 * cursor, sin cambiar de pestaña ni perder el foco.
 */
export type InputMode = 'auto' | 'draw' | 'text';

export const INPUT_MODES: readonly InputMode[] = ['auto', 'draw', 'text'];

/** Qué hace un `pointerdown` sobre la página. */
export type PointerRoute = 'ink' | 'eraser' | 'text' | 'gesture' | 'object';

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
  /** Dedos ya apoyados antes de este. */
  activeTouches: number;
}): PointerRoute {
  const { inputMode, pointerType, buttons, onObject, activeTouches } = args;

  if (pointerType === 'pen' && inputMode !== 'text' && (buttons & PEN_BARREL || buttons & PEN_ERASER)) return 'eraser';
  if (onObject) return 'object';
  if (pointerType === 'touch' && activeTouches > 0) return 'gesture';

  switch (inputMode) {
    case 'draw':
      return 'ink';
    case 'auto':
      return pointerType === 'pen' ? 'ink' : 'text';
    case 'text':
      return 'text';
  }
}
