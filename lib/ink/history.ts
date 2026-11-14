/**
 * Pila de deshacer/rehacer de la tinta y los objetos, independiente de la del
 * editor de texto (Tiptap tiene la suya). Guarda instantáneas completas: los
 * arrays son inmutables y comparten los trazos que no cambian, así que una
 * instantánea cuesta poco más que un array de referencias.
 */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export const HISTORY_LIMIT = 100;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

export function pushHistory<T>(h: History<T>, next: T, limit = HISTORY_LIMIT): History<T> {
  if (next === h.present) return h;
  const past = [...h.past, h.present];
  if (past.length > limit) past.splice(0, past.length - limit);
  return { past, present: next, future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  const previous = h.past[h.past.length - 1];
  return { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  const [next, ...future] = h.future;
  return { past: [...h.past, h.present], present: next, future };
}

/** Sustituye el presente sin dejar rastro (p. ej. al combinar con otra pestaña). */
export function replacePresent<T>(h: History<T>, present: T): History<T> {
  return { ...h, present };
}
