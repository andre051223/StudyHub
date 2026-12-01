import type { CanvasObject, InkStroke } from '../types';
import { isEmptyBox, strokeBounds, unionBoxes, type Box } from './geometry';
import { objectBounds } from '../canvas/transform';
import {
  DEFAULT_PAGE_HEIGHT,
  MAX_PAGE_HEIGHT,
  MAX_PAGE_WIDTH,
  MAX_STORED_PAGE_HEIGHT,
  MIN_PAGE_WIDTH,
  TEXT_COLUMN_WIDTH,
} from './points';

/**
 * Tamaño de la hoja: crece hacia la derecha y hacia abajo, nunca hacia la
 * izquierda ni hacia arriba (las coordenadas de lo ya escrito no se mueven).
 *
 * - **Tinta y objetos** la hacen crecer en los dos ejes al terminar cerca del
 *   borde, hasta MAX_PAGE_WIDTH × MAX_PAGE_HEIGHT.
 * - **Texto con teclado** solo la hace crecer hacia abajo, y sin el tope de
 *   MAX_PAGE_HEIGHT: la hoja recorta lo que se sale y el texto quedaría oculto.
 * - **Páginas que ya superan MAX_PAGE_HEIGHT** conservan su alto: no se
 *   agrandan más hacia abajo (salvo por el texto) ni se encogen solas.
 * - Solo `trimToContent` reduce la hoja.
 */

/** Distancia al borde a partir de la cual la hoja crece. */
export const GROW_MARGIN = 240;
/** Cuánto se deja libre más allá de lo escrito al crecer. */
export const GROW_STEP = 480;
/** «Ampliar a la derecha»: una hoja más de ancho. */
export const EXPAND_WIDTH_STEP = TEXT_COLUMN_WIDTH;
/** «Ampliar hacia abajo»: una hoja más de alto. */
export const EXPAND_HEIGHT_STEP = DEFAULT_PAGE_HEIGHT;

export interface PageSize {
  width: number;
  height: number;
}

export type PageAxis = 'right' | 'down';

/** Lo que importa de una caja para crecer: hasta dónde llega. */
export type ReachBox = Pick<Box, 'maxX' | 'maxY'>;

function sameSize(a: PageSize, b: PageSize): boolean {
  return a.width === b.width && a.height === b.height;
}

/** Devuelve `size` tal cual si no cambió: quien llama puede comparar por referencia. */
function keep(size: PageSize, next: PageSize): PageSize {
  return sameSize(size, next) ? size : next;
}

/** Eje que crece hasta `wanted` sin pasar de `max` y sin encoger nunca. */
function growAxis(current: number, wanted: number, max: number): number {
  return Math.max(current, Math.min(max, Math.ceil(wanted)));
}

/**
 * La hoja crece para que lo dibujado en `bounds` (un trazo, un objeto, una
 * selección movida) quede a más de GROW_MARGIN del borde derecho e inferior.
 * Nunca reduce ni pasa de los máximos.
 */
export function growForBounds(size: PageSize, bounds: ReachBox | null): PageSize {
  if (!bounds || !Number.isFinite(bounds.maxX) || !Number.isFinite(bounds.maxY)) return size;
  const width = bounds.maxX + GROW_MARGIN > size.width ? growAxis(size.width, bounds.maxX + GROW_STEP, MAX_PAGE_WIDTH) : size.width;
  const height = bounds.maxY + GROW_MARGIN > size.height ? growAxis(size.height, bounds.maxY + GROW_STEP, MAX_PAGE_HEIGHT) : size.height;
  return keep(size, { width, height });
}

/**
 * La hoja crece hacia abajo con el texto con teclado (`textHeight`: alto de la
 * capa de Tiptap). Sin el tope de MAX_PAGE_HEIGHT: el texto nunca se oculta.
 */
export function growForText(size: PageSize, textHeight: number): PageSize {
  if (!Number.isFinite(textHeight)) return size;
  const needed = textHeight + GROW_MARGIN;
  if (needed <= size.height) return size;
  return keep(size, { width: size.width, height: growAxis(size.height, needed + GROW_STEP / 2, MAX_STORED_PAGE_HEIGHT) });
}

/** Si el botón «Ampliar hoja» puede ampliar en ese eje. */
export function canExpand(size: PageSize, axis: PageAxis): boolean {
  return axis === 'right' ? size.width < MAX_PAGE_WIDTH : size.height < MAX_PAGE_HEIGHT;
}

/**
 * Botón «Ampliar hoja»: una hoja más hacia la derecha (+960) o hacia abajo
 * (+1358), sin pasar del máximo. `atLimit`: tras ampliar, ese eje ya no
 * puede crecer más (el botón se deshabilita).
 */
export function expandPage(size: PageSize, axis: PageAxis): { size: PageSize; atLimit: boolean } {
  const next =
    axis === 'right'
      ? { width: growAxis(size.width, size.width + EXPAND_WIDTH_STEP, MAX_PAGE_WIDTH), height: size.height }
      : { width: size.width, height: growAxis(size.height, size.height + EXPAND_HEIGHT_STEP, MAX_PAGE_HEIGHT) };
  const result = keep(size, next);
  return { size: result, atLimit: !canExpand(result, axis) };
}

/** Caja de todos los trazos y objetos de la página; null si no hay ninguno. */
export function contentBounds(strokes: InkStroke[], objects: CanvasObject[]): Box | null {
  if (strokes.length === 0 && objects.length === 0) return null;
  const box = unionBoxes([...strokes.map(strokeBounds), ...objects.map(objectBounds)]);
  return isEmptyBox(box) ? null : box;
}

/**
 * «Recortar al contenido»: reduce la hoja a lo usado (tinta, objetos y texto
 * con teclado) más GROW_MARGIN. Nunca por debajo de 960 × DEFAULT_PAGE_HEIGHT,
 * nunca cortando nada y nunca agrandando la hoja.
 */
export function trimToContent(size: PageSize, content: ReachBox | null, textHeight: number): PageSize {
  const usedX = content && Number.isFinite(content.maxX) ? content.maxX : 0;
  const usedY = Math.max(content && Number.isFinite(content.maxY) ? content.maxY : 0, Number.isFinite(textHeight) ? textHeight : 0);
  const width = Math.min(size.width, Math.max(MIN_PAGE_WIDTH, Math.ceil(usedX + GROW_MARGIN)));
  const height = Math.min(size.height, Math.max(DEFAULT_PAGE_HEIGHT, Math.ceil(usedY + GROW_MARGIN)));
  return keep(size, { width, height });
}

/** Si «Recortar al contenido» cambiaría algo (si no, la opción se deshabilita). */
export function canTrim(size: PageSize, content: ReachBox | null, textHeight: number): boolean {
  return trimToContent(size, content, textHeight) !== size;
}

/**
 * Tamaño tras combinar con lo que guardó otra pestaña (conflicto de
 * `note_canvas.version`). Combinación a tres bandas por eje, como la de los
 * trazos (`mergeById`):
 *
 * - si aquí no cambió respecto a `base` (lo último guardado que conoce esta
 *   pestaña), gana el remoto: así un «Recortar» de la otra pestaña se respeta;
 * - si solo cambió aquí, gana el local;
 * - si cambió en las dos, el mayor.
 *
 * Después, la hoja crece lo necesario para el contenido ya combinado y el
 * texto (`growForBounds`, `growForText`): nunca queda nada fuera.
 */
export function mergePageSize(
  base: PageSize,
  local: PageSize,
  remote: PageSize,
  content: ReachBox | null,
  textHeight: number
): PageSize {
  const axis = (b: number, l: number, r: number) => (l === b ? r : r === b ? l : Math.max(l, r));
  const merged = { width: axis(base.width, local.width, remote.width), height: axis(base.height, local.height, remote.height) };
  return growForText(growForBounds(merged, content), textHeight);
}
