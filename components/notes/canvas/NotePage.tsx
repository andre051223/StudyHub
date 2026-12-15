'use client';

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Copy, Shapes, Trash2, X } from 'lucide-react';
import type { CanvasObject, InkStroke, PaperType, ShapeData, ShapeKind } from '@/lib/types';
import { createShape, SHAPE_LABELS } from '@/lib/canvas/objects';
import { eraseObjects, lineFromEndpoints as lineBox, objectAtPoint, objectBounds, objectInLasso, scaleObject, translateObject } from '@/lib/canvas/transform';
import { recognizeShape, type RecognizedShape } from '@/lib/ink/recognize';
import { ObjectLayer } from './objects/ObjectLayer';
import { TEXT_COLUMN_WIDTH, clampPressure, flattenTriples, type Triple } from '@/lib/ink/points';
import { isEmptyBox, snapLine, straightPoints, strokeBounds, strokeInLasso, transformStroke, unionBoxes, type Box } from '@/lib/ink/geometry';
import { eraseArea, eraseWholeStrokes } from '@/lib/ink/eraser';
import { finalizeStroke } from '@/lib/ink/simplify';
import { isInkTool, type DrawTool } from '@/lib/ink/tools';
import { pageTouchAction, routePointer, type InputMode } from '@/lib/ink/input';
import { clamp, isTap, momentumStep, PAN_SLOP_PX, pushSample, releaseVelocity, type PanSample, type Velocity } from '@/lib/ink/pan';
import { newInkId } from '@/lib/ink/ids';
import type { ReachBox } from '@/lib/ink/page';
import { MARGIN_X, PAPER_PALETTE, paperBackground } from '../paper';
import { drawStroke, paintLayer, placeCanvas, prepareWindow, wantedResolution, type PaintedLayer } from './render';
import { nextWindow, type RenderWindow } from '@/lib/ink/viewport';
import type { CanvasDoc } from './useCanvasPersistence';
import type { InkSettings } from './useInkSettings';

/** Si los objetos se manipulan (`text`) o la página solo dibuja (`draw`). */
export type EditMode = 'text' | 'draw';

interface Props {
  /** Modo de entrada (`lib/ink/input.ts`), independiente de la pestaña de la cinta. */
  inputMode: InputMode;
  settings: InkSettings;
  onPenDetected: () => void;
  doc: CanvasDoc;
  commit: (doc: CanvasDoc) => void;
  /** Ancho lógico de la hoja (960–4800). El texto ocupa siempre la columna de TEXT_COLUMN_WIDTH. */
  pageWidth: number;
  pageHeight: number;
  /** La hoja crece (a la derecha y hacia abajo) para lo que llega hasta `bounds`. */
  growPage: (bounds: ReachBox | null) => void;
  /** Alto de la capa de texto: la hoja crece hacia abajo con él. */
  onTextHeight: (height: number) => void;
  /**
   * Ancho del contenedor desplazable (px de pantalla). Con él se fija el borde
   * izquierdo de la hoja: al crecer a la derecha, lo escrito no se mueve.
   */
  viewportWidth: number;
  paperType: PaperType;
  paperSpacing: number;
  selection: Set<string>;
  onSelectionChange: (ids: Set<string>) => void;
  /** Objeto seleccionado en modo texto (formas y gráficas). */
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  /** Forma que se va a dibujar arrastrando; null si no se está colocando. */
  placing: ShapeKind | null;
  onPlaced: () => void;
  shapeStyle: Partial<ShapeData>;
  onEditObject: (id: string) => void;
  editingTextId: string | null;
  onEditText: (id: string | null) => void;
  /** Escala de pantalla (píxeles por unidad lógica); la decide InkWorkspace. */
  scale: number;
  /**
   * Escala con la que se calcula la resolución de los <canvas>. Durante el
   * pellizco `scale` cambia en cada movimiento, pero la resolución solo se
   * recalcula al soltar.
   */
  renderScale: number;
  /** Título y fecha, escritos en la esquina superior izquierda del papel. */
  titleBlock: React.ReactNode;
  /** Capa de texto: el editor Tiptap. */
  children: React.ReactNode;
  ref?: React.Ref<NotePageHandle>;
}

export interface NotePageHandle {
  /** Centro de la zona visible de la página, en coordenadas lógicas. */
  visibleCenter: () => { x: number; y: number };
  /** Punto de la pantalla en coordenadas lógicas de la página (p. ej. donde se suelta una imagen). */
  pointAt: (clientX: number, clientY: number) => { x: number; y: number };
}

/** Tras soltar el lápiz quieto, la oferta de convertir en forma dura esto. */
const OFFER_MS = 6000;
/** Tiempo con el lápiz quieto al final del trazo para ofrecer la forma. */
const HOLD_MS = 500;
const HOLD_TOLERANCE = 3;

/**
 * Rechazo de palma: un dedo que se apoya mientras el lápiz está cerca de la
 * hoja (apoyado, o flotando encima hace menos de esto) es la palma o el
 * meñique de quien escribe, no un dedo que quiere desplazar.
 */
const PALM_WINDOW_MS = 400;

/** Margen (px de pantalla) alrededor del borde de una forma al tocarla. */
const TAP_RADIUS_PX = 14;

/** Relleno horizontal del envoltorio de la hoja (px-2), en px de pantalla. */
const OUTER_PADDING_X = 8;
/** Alto mínimo de la franja del título, en unidades lógicas. */
const TITLE_MIN_HEIGHT = 120;

type Interaction =
  | {
      kind: 'ink';
      pointerId: number;
      tool: Exclude<DrawTool, 'eraser-stroke' | 'eraser-area' | 'lasso'>;
      points: Triple[];
      /** Punto donde el lápiz empezó a estar quieto, y si ya pasó HOLD_MS. */
      holdAt: { x: number; y: number };
      held: boolean;
    }
  | {
      kind: 'erase';
      pointerId: number;
      whole: boolean;
      working: InkStroke[];
      workingObjects: CanvasObject[];
      changed: boolean;
      /** Último punto borrado: el borrador barre el tramo hasta el siguiente. */
      lastX: number;
      lastY: number;
    }
  | { kind: 'lasso'; pointerId: number; polygon: number[] }
  | { kind: 'move'; pointerId: number; startX: number; startY: number; base: InkStroke[]; baseObjects: CanvasObject[] }
  | {
      kind: 'scale';
      pointerId: number;
      originX: number;
      originY: number;
      startDist: number;
      base: InkStroke[];
      baseObjects: CanvasObject[];
    };

/** Un dedo desplazando la hoja (ver `lib/ink/pan.ts`). */
interface Pan {
  pointerId: number;
  startX: number;
  startY: number;
  /** `timeStamp` al apoyar el dedo. */
  startAt: number;
  lastX: number;
  lastY: number;
  /** Posición del scroll con decimales: scrollLeft/scrollTop redondean. */
  left: number;
  top: number;
  /** Ya pasó PAN_SLOP_PX: deja de ser un toque. */
  started: boolean;
  samples: PanSample[];
  /** Bloque de código o tabla más ancho que la hoja: se desplaza primero en horizontal. */
  inner: HTMLElement | null;
}

/** Vista previa mientras se borra, se mueve o se escala con el lazo. */
interface Preview {
  strokes: InkStroke[];
  objects: CanvasObject[];
}

/** Oferta de convertir el último trazo en una forma limpia. */
interface ShapeOffer {
  strokeId: string;
  shape: RecognizedShape;
}

/**
 * Una página de cuaderno: un lienzo lógico de `pageWidth` × `pageHeight`
 * (crece a la derecha y hacia abajo, ver lib/ink/page.ts) que se escala con
 * CSS. El texto con teclado ocupa siempre la columna de TEXT_COLUMN_WIDTH. Texto, tinta y objetos comparten esas
 * coordenadas, así la tinta sigue alineada con el texto aunque cambie el
 * tamaño de la ventana.
 *
 * Capas, de abajo arriba: papel (fondo), resaltador, texto (Tiptap), objetos
 * (formas y gráficas, ObjectLayer), tinta, trazo en curso y selección.
 *
 * Captura con Pointer Events (lápiz, ratón y dedo, sin APIs propietarias):
 * presión, eventos agrupados (`getCoalescedEvents`) y, mientras se dibuja,
 * solo se repinta el trazo en curso.
 */
export function NotePage({
  inputMode,
  settings,
  onPenDetected,
  doc,
  commit: commitProp,
  pageWidth,
  pageHeight,
  growPage,
  onTextHeight,
  viewportWidth,
  paperType,
  paperSpacing,
  selection,
  onSelectionChange,
  selectedObjectId,
  onSelectObject,
  placing,
  onPlaced,
  shapeStyle,
  onEditObject,
  editingTextId,
  onEditText,
  scale,
  renderScale,
  titleBlock,
  children,
  ref,
}: Props) {
  const outerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const highlightCanvas = useRef<HTMLCanvasElement>(null);
  const inkCanvas = useRef<HTMLCanvasElement>(null);
  const liveCanvas = useRef<HTMLCanvasElement>(null);

  const scaleRef = useRef(scale);
  const [preview, setPreviewState] = useState<Preview | null>(null);
  const previewRef = useRef<Preview | null>(null);
  const setPreview = useCallback((next: Preview | null) => {
    previewRef.current = next;
    setPreviewState(next);
  }, []);
  const [offer, setOffer] = useState<ShapeOffer | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const interaction = useRef<Interaction | null>(null);
  /** Dedos apoyados en la página (para distinguir el segundo dedo). */
  const touches = useRef(new Set<number>());
  /** `pointerType` del puntero que está dibujando o moviendo la selección; null si ninguno. */
  const activeInkPointer = useRef<string | null>(null);
  const frame = useRef<number | null>(null);
  const hover = useRef<{ x: number; y: number } | null>(null);
  /** Zona del lienzo en curso pintada en el último fotograma (se limpia solo eso). */
  const liveDirty = useRef<Box | null>(null);
  const pan = useRef<Pan | null>(null);
  /** Dedos que empezaron desplazando: tras un pellizco, el que queda lo retoma. */
  const panFingers = useRef(new Set<number>());
  const momentum = useRef<number | null>(null);
  /** `timeStamp` del último evento del lápiz sobre la hoja (apoyado o flotando). */
  const penNearAt = useRef(-Infinity);

  // Lo que leen los manejadores de eventos: siempre el valor actual, nunca el
  // de un closure congelado.
  const latest = useRef({ doc, settings, inputMode, pageWidth, pageHeight, renderScale, selection });
  /** `finishInteraction` actual, para las escuchas de ventana. */
  const finishRef = useRef<(cancelled: boolean) => void>(() => {});
  useEffect(() => {
    latest.current = { doc, settings, inputMode, pageWidth, pageHeight, renderScale, selection };
    scaleRef.current = scale;
    finishRef.current = finishInteraction;
  });

  /**
   * Confirma un cambio y lo deja ya en `latest`: si en el mismo evento se
   * cierra un trazo y empieza otra interacción (un borrado, p. ej.), la
   * segunda parte del documento con el trazo y no lo pierde al confirmar.
   */
  function commit(next: CanvasDoc) {
    latest.current = { ...latest.current, doc: next };
    commitProp(next);
  }

  const palette = PAPER_PALETTE[settings.paperColor];
  const strokes = preview?.strokes ?? doc.strokes;
  const objects = preview?.objects ?? doc.objects;
  /** Los objetos se manipulan salvo en «Solo dibujo». */
  const mode: EditMode = inputMode === 'draw' ? 'draw' : 'text';

  // Rechazo de palma: con el lápiz dibujando o cerca de la hoja se cancelan
  // los eventos táctiles (los del lápiz y los de la palma), así la palma no
  // mueve el cursor ni abre el teclado; y no siguen subiendo, así tampoco
  // activan el pellizco de InkWorkspace (una palma suele dar dos contactos).
  // Que el lápiz no desplace la hoja no depende de esto (Chrome entrega estos
  // eventos como no cancelables durante la inercia de un desplazamiento): lo
  // garantiza `touch-action: none`. Escuchas nativas y no pasivas: las props
  // de React son pasivas. El `pointerdown` llega antes que `touchstart`.
  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    function block(e: TouchEvent) {
      // En «Solo texto» el lápiz no dibuja: ni palma que rechazar ni trazo que proteger.
      if (latest.current.inputMode === 'text') return;
      if (activeInkPointer.current !== 'pen') {
        // Lápiz cerca, sin dibujar: solo se rechazan los contactos de la piel
        // (`touchType` «direct»), nunca el propio lápiz (sus toques en los
        // botones de la hoja deben llegar) ni los controles de la tinta.
        if (e.timeStamp - penNearAt.current >= PALM_WINDOW_MS) return;
        if ((e.target as Element | null)?.closest?.('[data-ink-ui]')) return;
        const skin = Array.from(e.changedTouches).some((t) => (t as Touch & { touchType?: string }).touchType === 'direct');
        if (!skin) return;
      }
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    }
    el.addEventListener('touchstart', block, { passive: false });
    el.addEventListener('touchmove', block, { passive: false });
    return () => {
      el.removeEventListener('touchstart', block);
      el.removeEventListener('touchmove', block);
    };
  }, []);

  // La inercia del desplazamiento con el dedo se detiene con cualquier toque
  // nuevo (dentro o fuera de la hoja) y con la rueda del ratón.
  const stopMomentum = useCallback(() => {
    if (momentum.current !== null) cancelAnimationFrame(momentum.current);
    momentum.current = null;
  }, []);
  useEffect(() => {
    const el = scrollerEl();
    if (!el) return;
    el.addEventListener('pointerdown', stopMomentum, true);
    el.addEventListener('wheel', stopMomentum, { passive: true });
    return () => {
      el.removeEventListener('pointerdown', stopMomentum, true);
      el.removeEventListener('wheel', stopMomentum);
      stopMomentum();
    };
  }, [stopMomentum]);

  // Si la página deja de verse o la ventana pierde el foco a mitad de trazo
  // (otra app, un aviso del sistema, el menú del botón del S Pen), el
  // `pointerup` puede no llegar nunca. Se cierra lo que hubiera en curso: si
  // no, la interacción quedaba abierta y el lápiz no volvía a dibujar.
  useEffect(() => {
    function close() {
      pan.current = null;
      finishRef.current(false);
    }
    function onVisibility() {
      if (document.visibilityState === 'hidden') close();
    }
    window.addEventListener('blur', close);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', close);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      visibleCenter() {
        const scroller = outerRef.current?.closest('[data-ink-scroll]') as HTMLElement | null;
        const page = pageRef.current;
        if (!scroller || !page) return { x: TEXT_COLUMN_WIDTH / 2, y: 300 };
        const s = scroller.getBoundingClientRect();
        const p = page.getBoundingClientRect();
        const cx = (Math.max(s.left, p.left) + Math.min(s.right, p.right)) / 2;
        const cy = (Math.max(s.top, p.top) + Math.min(s.bottom, p.bottom)) / 2;
        return {
          x: Math.min(latest.current.pageWidth - 40, Math.max(40, (cx - p.left) / scaleRef.current)),
          y: Math.max(40, (cy - p.top) / scaleRef.current),
        };
      },
      pointAt(clientX: number, clientY: number) {
        const page = pageRef.current;
        if (!page) return { x: TEXT_COLUMN_WIDTH / 2, y: 300 };
        const p = page.getBoundingClientRect();
        return {
          x: Math.min(latest.current.pageWidth - 40, Math.max(40, (clientX - p.left) / scaleRef.current)),
          y: Math.max(40, (clientY - p.top) / scaleRef.current),
        };
      },
    }),
    []
  );

  // La oferta de convertir en forma caduca sola.
  useEffect(() => {
    if (!offer) return;
    const t = setTimeout(() => setOffer(null), OFFER_MS);
    return () => clearTimeout(t);
  }, [offer]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
    },
    []
  );

  // ── La página crece con el texto (solo hacia abajo) ─────────
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => onTextHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [onTextHeight]);

  // ── Capas estáticas ─────────────────────────────────────────
  // Se repinta solo la zona de los trazos que cambiaron (`paintLayer`). Al
  // borrar, la lista de trazos cambia en cada movimiento del lápiz: antes eso
  // era un render de React y un repintado completo de las dos capas por
  // evento, y en tablet el borrador se quedaba muy por detrás del lápiz.
  //
  // Las tres capas (resaltador, tinta y trazo en curso) cubren la misma
  // **ventana** de la hoja (lib/ink/viewport.ts): la hoja entera si cabe en
  // ~16 Mpx con la nitidez de la pantalla; si no (hoja ampliada, página muy
  // larga), lo visible más un margen, que se recoloca al desplazar o hacer
  // zoom. Así la tinta se ve igual de nítida en una hoja de 960 × 1358 que en
  // una de 4800 × 6790. La ventana se coloca sin React (estilos del <canvas>)
  // para no rerenderizar la página al desplazar.
  const inkLayer = useRef<PaintedLayer | null>(null);
  const highlightLayer = useRef<PaintedLayer | null>(null);
  const staticFrame = useRef<number | null>(null);
  const windowRef = useRef<RenderWindow | null>(null);

  /** Zona de la hoja que se ve en el contenedor desplazable, en unidades lógicas. */
  const visibleArea = useCallback((): Box | null => {
    const scroller = outerRef.current?.closest<HTMLElement>('[data-ink-scroll]');
    const page = pageRef.current;
    if (!scroller || !page) return null;
    const s = scroller.getBoundingClientRect();
    const p = page.getBoundingClientRect();
    const k = scaleRef.current;
    return { minX: (s.left - p.left) / k, minY: (s.top - p.top) / k, maxX: (s.right - p.left) / k, maxY: (s.bottom - p.top) / k };
  }, []);

  /**
   * Recoloca la ventana si hace falta (`nextWindow`). Devuelve si cambió: las
   * capas estáticas se repintan enteras y el trazo en curso se limpia.
   */
  const updateWindow = useCallback((): boolean => {
    const { pageWidth: w, pageHeight: h, renderScale: rs } = latest.current;
    const visible = visibleArea() ?? { minX: 0, minY: 0, maxX: w, maxY: h };
    const next = nextWindow(windowRef.current, visible, { width: w, height: h }, wantedResolution(rs));
    if (!next) return false;
    windowRef.current = next;
    for (const c of [highlightCanvas.current, inkCanvas.current, liveCanvas.current]) if (c) placeCanvas(c, next);
    // El lienzo del trazo en curso pinta en otro sitio: lo de antes no vale.
    if (liveCanvas.current) prepareWindow(liveCanvas.current, next);
    liveDirty.current = null;
    return true;
  }, [visibleArea]);

  const paintStatic = useCallback((all: InkStroke[]) => {
    const win = windowRef.current;
    if (!win) return;
    const ink: InkStroke[] = [];
    const hl: InkStroke[] = [];
    for (const s of all) (s.tool === 'highlighter' ? hl : ink).push(s);
    if (inkCanvas.current) inkLayer.current = paintLayer(inkCanvas.current, inkLayer.current, ink, win);
    if (highlightCanvas.current) {
      highlightLayer.current = paintLayer(highlightCanvas.current, highlightLayer.current, hl, win);
    }
  }, []);

  /** Lo que deben mostrar las capas estáticas ahora mismo. */
  const shownStrokes = useCallback((): InkStroke[] => {
    const act = interaction.current;
    if (act?.kind === 'erase') return act.working;
    return previewRef.current?.strokes ?? latest.current.doc.strokes;
  }, []);

  /** Repinta las capas estáticas en el próximo fotograma (una vez por fotograma). */
  const requestStatic = useCallback(() => {
    if (staticFrame.current !== null) return;
    staticFrame.current = requestAnimationFrame(() => {
      staticFrame.current = null;
      paintStatic(shownStrokes());
    });
  }, [paintStatic, shownStrokes]);

  // Trazos, tamaño de la hoja o zoom (también en vivo durante el pellizco:
  // la ventana sigue a lo visible, la resolución solo cambia al soltar).
  useEffect(() => {
    updateWindow();
    const act = interaction.current;
    paintStatic(act?.kind === 'erase' ? act.working : strokes);
  }, [strokes, pageWidth, pageHeight, renderScale, scale, updateWindow, paintStatic]);

  useEffect(
    () => () => {
      if (staticFrame.current !== null) cancelAnimationFrame(staticFrame.current);
    },
    []
  );

  // ── Trazo en curso / cursor del borrador / lazo ─────────────
  const drawLive = useCallback(() => {
    frame.current = null;
    const canvas = liveCanvas.current;
    if (!canvas) return;
    // Solo se limpia lo que se pintó en el fotograma anterior: limpiar entero
    // un lienzo de hasta 16 Mpx en cada movimiento del lápiz (también al
    // pasarlo por encima sin tocar) cargaba el hilo principal sin necesidad.
    // Misma ventana y resolución que las capas estáticas: el trazo en curso
    // se ve igual de nítido que el terminado.
    const win = windowRef.current;
    if (!win) return;
    const ctx = prepareWindow(canvas, win, false);
    if (!ctx) return;
    const prev = liveDirty.current;
    if (prev) ctx.clearRect(prev.minX, prev.minY, prev.maxX - prev.minX, prev.maxY - prev.minY);
    let dirty: Box | null = null;
    const mark = (b: Box, pad: number) => {
      if (isEmptyBox(b)) return;
      const padded = { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
      dirty = dirty ? unionBoxes([dirty, padded]) : padded;
    };
    const act = interaction.current;
    const { settings: s } = latest.current;

    if (act?.kind === 'ink') {
      const points =
        s.ruler && act.points.length > 1
          ? straightPoints(act.points[0], snapLine(act.points[0], act.points[act.points.length - 1]))
          : flattenTriples(act.points);
      const stroke = currentStroke(act.tool, s, points);
      drawStroke(ctx, stroke, false);
      // El contorno de perfect-freehand y la pluma caligráfica pueden salirse
      // un poco del grosor nominal: margen holgado.
      mark(strokeBounds(stroke), stroke.size * 1.5 + 4);
    } else if (act?.kind === 'lasso' && act.polygon.length >= 4) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i + 1 < act.polygon.length; i += 2) {
        minX = Math.min(minX, act.polygon[i]);
        maxX = Math.max(maxX, act.polygon[i]);
        minY = Math.min(minY, act.polygon[i + 1]);
        maxY = Math.max(maxY, act.polygon[i + 1]);
      }
      mark({ minX, minY, maxX, maxY }, 4 / scaleRef.current + 2);
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5 / scaleRef.current;
      // El lienzo no entiende variables CSS: el color de marca se resuelve al
      // dibujar.
      const accent =
        getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#67b31f';
      ctx.strokeStyle = accent;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(act.polygon[0], act.polygon[1]);
      for (let i = 2; i < act.polygon.length; i += 2) ctx.lineTo(act.polygon[i], act.polygon[i + 1]);
      ctx.closePath();
      ctx.globalAlpha = 0.08;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.restore();
    }

    const tool = s.tool;
    // `hover` solo existe con un puntero que dibuja (ver handlePointerMove).
    if (hover.current && (tool === 'eraser-area' || tool === 'eraser-stroke' || act?.kind === 'erase')) {
      ctx.save();
      ctx.lineWidth = 1 / scaleRef.current;
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.9)';
      ctx.beginPath();
      ctx.arc(hover.current.x, hover.current.y, s.eraserSize / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      const { x, y } = hover.current;
      const r = s.eraserSize / 2;
      mark({ minX: x - r, minY: y - r, maxX: x + r, maxY: y + r }, 2 / scaleRef.current + 2);
    }
    liveDirty.current = dirty;
  }, []);

  const requestLive = useCallback(() => {
    if (frame.current === null) frame.current = requestAnimationFrame(drawLive);
  }, [drawLive]);

  // Al desplazar (dedo, inercia, rueda, barras) o cambiar el tamaño de la
  // vista, la ventana se recoloca si lo visible se sale de ella. Una vez por
  // fotograma; con una hoja que cabe entera no hace nada.
  useEffect(() => {
    const el = outerRef.current?.closest<HTMLElement>('[data-ink-scroll]');
    if (!el) return;
    let raf: number | null = null;
    const check = () => {
      if (raf !== null) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        if (!updateWindow()) return;
        paintStatic(shownStrokes());
        requestLive();
      });
    };
    el.addEventListener('scroll', check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', check);
      ro.disconnect();
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [updateWindow, paintStatic, shownStrokes, requestLive]);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  // ── Coordenadas ─────────────────────────────────────────────
  function toLogical(clientX: number, clientY: number, rect: DOMRect = pageRef.current!.getBoundingClientRect()) {
    return { x: (clientX - rect.left) / scaleRef.current, y: (clientY - rect.top) / scaleRef.current };
  }

  /** `rect`: la caja de la hoja, medida una vez por evento y no por cada muestra agrupada. */
  function triple(e: PointerEvent | React.PointerEvent, rect?: DOMRect): Triple {
    const { x, y } = toLogical(e.clientX, e.clientY, rect);
    // Solo el lápiz informa presión real; ratón y dedo, 0,5 constante.
    const pressure = e.pointerType === 'pen' ? clampPressure(e.pressure || 0.5) : 0.5;
    return [x, y, pressure];
  }

  /**
   * El puntero puede dibujar en el modo actual y la herramienta es un
   * borrador: entonces se pinta su círculo al pasar el lápiz por encima.
   */
  function wantsHoverCursor(pointerType: string) {
    const { inputMode: m, settings: s } = latest.current;
    if (s.tool !== 'eraser-area' && s.tool !== 'eraser-stroke') return false;
    return m === 'draw' ? pointerType !== 'touch' : m === 'auto' && pointerType === 'pen';
  }

  /**
   * Captura el puntero en la página. Falla si el puntero ya no está apoyado
   * (un `pointerdown` que llega tarde con el hilo principal ocupado): entonces
   * no se empieza nada, porque su `pointerup` ya pasó y no la cerraría.
   */
  function capturePointer(pointerId: number): boolean {
    try {
      pageRef.current?.setPointerCapture(pointerId);
      return true;
    } catch {
      return false;
    }
  }

  /** Se descarta lo que estuviera haciendo el puntero activo (p. ej. al apoyar un segundo dedo). */
  function cancelInteraction() {
    interaction.current = null;
    activeInkPointer.current = null;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    setPreview(null);
    requestLive();
    // Un borrado descartado ya estaba pintado en el lienzo (sin React): se
    // vuelve a pintar el documento tal como está.
    requestStatic();
  }

  // ── Desplazamiento con el dedo ──────────────────────────────
  function scrollerEl(): HTMLElement | null {
    return outerRef.current?.closest<HTMLElement>('[data-ink-scroll]') ?? null;
  }

  function beginPan(e: React.PointerEvent, started: boolean) {
    const el = scrollerEl();
    if (!el) return;
    const inner = (e.target as Element).closest<HTMLElement>('.ProseMirror pre, .ProseMirror .tableWrapper');
    pan.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startAt: e.timeStamp,
      lastX: e.clientX,
      lastY: e.clientY,
      left: el.scrollLeft,
      top: el.scrollTop,
      started,
      samples: [{ t: e.timeStamp, x: e.clientX, y: e.clientY }],
      inner: inner && inner.scrollWidth > inner.clientWidth ? inner : null,
    };
    if (started) capturePointer(e.pointerId);
  }

  function movePan(e: React.PointerEvent) {
    const p = pan.current;
    const el = scrollerEl();
    if (!p || !el) return;
    if (!p.started) {
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < PAN_SLOP_PX) return;
      // Deja de ser un toque: desde aquí los movimientos de este dedo son de
      // la página aunque salga de la hoja.
      p.started = true;
      p.left = el.scrollLeft;
      p.top = el.scrollTop;
      capturePointer(e.pointerId);
    }
    let dx = -(e.clientX - p.lastX);
    const dy = -(e.clientY - p.lastY);
    if (p.inner) {
      const before = p.inner.scrollLeft;
      p.inner.scrollLeft = before + dx;
      dx -= p.inner.scrollLeft - before;
    }
    p.left = clamp(p.left + dx, 0, el.scrollWidth - el.clientWidth);
    p.top = clamp(p.top + dy, 0, el.scrollHeight - el.clientHeight);
    el.scrollLeft = p.left;
    el.scrollTop = p.top;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    pushSample(p.samples, { t: e.timeStamp, x: e.clientX, y: e.clientY });
  }

  function endPan(fling: boolean, now: number) {
    const p = pan.current;
    pan.current = null;
    if (!p?.started || !fling) return;
    const v = releaseVelocity(p.samples, now);
    if (v.vx !== 0 || v.vy !== 0) startMomentum(v);
  }

  function startMomentum(initial: Velocity) {
    const el = scrollerEl();
    if (!el) return;
    stopMomentum();
    let v = initial;
    let left = el.scrollLeft;
    let top = el.scrollTop;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(48, Math.max(0, now - last));
      last = now;
      const r = momentumStep(v, dt);
      const wantLeft = left + r.dx;
      const wantTop = top + r.dy;
      left = clamp(wantLeft, 0, el.scrollWidth - el.clientWidth);
      top = clamp(wantTop, 0, el.scrollHeight - el.clientHeight);
      // Al llegar a un borde, ese eje se detiene.
      v = { vx: left === wantLeft ? r.v.vx : 0, vy: top === wantTop ? r.v.vy : 0 };
      el.scrollLeft = left;
      el.scrollTop = top;
      if (r.done || (v.vx === 0 && v.vy === 0)) {
        momentum.current = null;
        return;
      }
      momentum.current = requestAnimationFrame(step);
    };
    momentum.current = requestAnimationFrame(step);
  }

  // ── Eventos de puntero ──────────────────────────────────────
  function beginInteraction(e: React.PointerEvent, toolOverride?: DrawTool) {
    const { doc: d, settings: s } = latest.current;
    const tool = toolOverride ?? s.tool;
    const p = triple(e);
    if (!capturePointer(e.pointerId)) return;
    activeInkPointer.current = e.pointerType;
    hideKeyboardWhileDrawing(latest.current.inputMode);

    setOffer(null);
    if (tool === 'lasso') {
      onSelectionChange(new Set());
      interaction.current = { kind: 'lasso', pointerId: e.pointerId, polygon: [p[0], p[1]] };
    } else if (tool === 'eraser-stroke' || tool === 'eraser-area') {
      interaction.current = {
        kind: 'erase',
        pointerId: e.pointerId,
        whole: tool === 'eraser-stroke',
        working: d.strokes,
        workingObjects: d.objects,
        changed: false,
        lastX: p[0],
        lastY: p[1],
      };
      eraseAt(p[0], p[1], true);
    } else if (isInkTool(tool)) {
      interaction.current = { kind: 'ink', pointerId: e.pointerId, tool, points: [p], holdAt: { x: p[0], y: p[1] }, held: false };
      armHold();
    } else {
      // Sin interacción no habrá pointerup que limpie: el lápiz no puede
      // quedar marcado como activo (bloquearía todos los toques).
      activeInkPointer.current = null;
      return;
    }
    hover.current = { x: p[0], y: p[1] };
    requestLive();
  }

  /**
   * Borra en (x, y) y en el tramo desde el punto anterior: con el lápiz rápido
   * dos eventos seguidos pueden quedar más lejos que el diámetro del borrador
   * y el trazo de en medio se salvaba.
   *
   * Los trazos se repintan directamente en el lienzo, una vez por fotograma
   * (`requestStatic`), sin pasar por React. Solo si se borra una forma se
   * actualiza la vista previa (la capa de objetos es de React).
   */
  function eraseAt(x: number, y: number, first = false) {
    const act = interaction.current;
    if (act?.kind !== 'erase') return;
    const r = latest.current.settings.eraserSize / 2;
    const step = Math.max(1, r * 0.6);
    const dist = first ? 0 : Math.hypot(x - act.lastX, y - act.lastY);
    const steps = Math.min(64, Math.ceil(dist / step));
    let strokesChanged = false;
    let objectsChanged = false;
    for (let i = steps === 0 ? 0 : 1; i <= steps; i++) {
      const t = steps === 0 ? 1 : i / steps;
      const px = act.lastX + (x - act.lastX) * t;
      const py = act.lastY + (y - act.lastY) * t;
      const res = act.whole ? eraseWholeStrokes(act.working, px, py, r) : eraseArea(act.working, px, py, r, newInkId);
      // Las formas no se pueden partir: con cualquiera de los dos borradores se
      // quitan enteras al tocar su contorno (o su interior si tienen relleno).
      const objs = eraseObjects(act.workingObjects, px, py, r);
      if (res.changed) {
        act.working = res.strokes;
        strokesChanged = true;
      }
      if (objs.changed) {
        act.workingObjects = objs.objects;
        objectsChanged = true;
      }
    }
    act.lastX = x;
    act.lastY = y;
    if (!strokesChanged && !objectsChanged) return;
    act.changed = true;
    if (objectsChanged) setPreview({ strokes: act.working, objects: act.workingObjects });
    else requestStatic();
  }

  /**
   * Conversión a forma: si el lápiz se queda quieto HOLD_MS al final del
   * trazo, al soltarlo se ofrece la forma limpia más cercana. El temporizador
   * se rearma cada vez que el lápiz se mueve más de HOLD_TOLERANCE.
   */
  function armHold() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (!latest.current.settings.shapeRecognition) return;
    holdTimer.current = setTimeout(() => {
      const act = interaction.current;
      if (act?.kind === 'ink') act.held = true;
    }, HOLD_MS);
  }

  function acceptOffer() {
    if (!offer) return;
    const d = latest.current.doc;
    const stroke = d.strokes.find((s) => s.id === offer.strokeId);
    if (!stroke) return setOffer(null);
    const r = offer.shape;
    const style = { stroke: stroke.color, strokeWidth: Math.max(1, Math.min(24, stroke.size)), textColor: stroke.color };
    const shape =
      r.kind === 'line' && r.from && r.to
        ? createShape('line', lineBox(r.from, r.to), style)
        : createShape(r.kind === 'line' ? 'rect' : r.kind, { x: r.x, y: r.y, width: r.width, height: r.height, rotation: r.rotation }, style);
    commit({ strokes: d.strokes.filter((s) => s.id !== stroke.id), objects: [...d.objects, shape] });
    setOffer(null);
  }

  /**
   * Toda la entrada de la página pasa por aquí, en fase de captura, y
   * `routePointer` decide qué hace cada puntero según el modo de entrada:
   *
   * - `ink` / `eraser`: se dibuja o se borra. `preventDefault()` suprime los
   *   eventos de ratón de compatibilidad, así el cursor de texto no se mueve,
   *   el editor no pierde el foco y el teclado virtual sigue abierto; y
   *   `stopPropagation()` evita que el texto o los objetos lo reciban.
   * - `text` / `object`: se deja pasar al editor (cursor, selección) o a la
   *   capa de objetos. Con un dedo, además, se desplaza la hoja.
   * - `scroll`: el dedo solo desplaza la hoja.
   * - `gesture`: segundo dedo. Se cancela lo que hacía el primero; el zoom y
   *   el desplazamiento los hace el pellizco de InkWorkspace.
   *
   * Con `touch-action: none` (modos que dibujan) el desplazamiento con el
   * dedo lo hace la página (beginPan); en «Solo texto» es el nativo.
   */
  function handlePointerDownCapture(e: React.PointerEvent) {
    const { inputMode: m, settings: s } = latest.current;
    const isTouch = e.pointerType === 'touch';
    if (e.pointerType === 'pen') {
      penNearAt.current = e.timeStamp;
      onPenDetected();
    }
    const target = e.target as Element;
    // Controles propios de la tinta (caja del lazo, «Convertir en forma»):
    // los manejan sus propios onPointerDown.
    if (target.closest('[data-ink-ui]')) return;

    if (isTouch) {
      if (e.isPrimary) {
        // El primer dedo de un gesto nuevo: lo que quedara apuntado es de un
        // gesto que el navegador cerró sin avisar a la página.
        touches.current.clear();
        panFingers.current.clear();
        pan.current = null;
        if (interaction.current && activeInkPointer.current === 'touch') finishInteraction(false);
      }
      // Rechazo de palma: con el lápiz dibujando o flotando sobre la hoja, un
      // dedo no hace nada (ni desplaza ni coloca el cursor). Solo en los modos
      // que dibujan: en «Solo texto» el lápiz no escribe y no hay palma que
      // rechazar.
      const penBusy = activeInkPointer.current === 'pen' || e.timeStamp - penNearAt.current < PALM_WINDOW_MS;
      if (penBusy && m !== 'text') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }

    const objectEl = target.closest('[data-canvas-object]');
    const onObject = objectEl !== null;
    const objectSelected = onObject && selectedObjectId !== null && objectEl.getAttribute('data-canvas-object') === selectedObjectId;
    const activeTouches = isTouch ? touches.current.size : 0;
    if (isTouch) touches.current.add(e.pointerId);

    const route = routePointer({
      inputMode: m,
      pointerType: e.pointerType,
      buttons: e.buttons,
      onObject,
      objectSelected,
      activeTouches,
      placing: placing !== null,
      touchDraws: s.touchDraw,
    });

    if (route === 'gesture') {
      pan.current = null;
      const act = interaction.current;
      if (act && touches.current.has(act.pointerId)) cancelInteraction();
      return;
    }

    if (route !== 'object') {
      // Tocar fuera de los objetos (o escribir encima con el lápiz) los
      // deselecciona. Si se estaba escribiendo en una forma, primero se
      // confirma su texto (blur síncrono).
      if (editingTextId && document.activeElement instanceof HTMLElement) document.activeElement.blur();
      // En «Solo dibujo» se decide al soltar: el dedo puede estar
      // desplazando la hoja (handleTap) y, con el lápiz, cambiar de pestaña a
      // mitad del trazo movería la hoja (finishInteraction).
      if (m !== 'draw') onSelectObject(null);
    }

    if (isTouch && (route === 'scroll' || route === 'text') && pageTouchAction(m) === 'none') {
      // El dedo desplaza la hoja. El evento sigue hasta el editor: un toque
      // sin moverse coloca el cursor como siempre.
      panFingers.current.add(e.pointerId);
      beginPan(e, false);
      return;
    }

    if (route !== 'ink' && route !== 'eraser') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (interaction.current) {
      // Un dedo no interrumpe a un lápiz ni a un ratón.
      if (isTouch) return;
      // Un lápiz o un ratón no se apoyan dos veces: si queda una interacción
      // abierta, su pointerup se perdió. Antes esto hacía `return` y el lápiz
      // dejaba de dibujar hasta recargar la página. Lo de un dedo (palma) se
      // descarta; lo de un lápiz, se guarda tal como quedó.
      if (activeInkPointer.current === 'touch') cancelInteraction();
      else finishInteraction(false);
    }
    e.preventDefault();
    e.stopPropagation();
    // El lápiz manda: si una palma estaba desplazando la hoja, se detiene.
    pan.current = null;
    beginInteraction(e, route === 'eraser' ? 'eraser-stroke' : undefined);
  }

  function handlePointerMove(e: React.PointerEvent) {
    // También al flotar sobre la hoja sin tocarla (S Pen, Apple Pencil con hover).
    if (e.pointerType === 'pen') penNearAt.current = e.timeStamp;
    // Con dos o más dedos el gesto es de InkWorkspace.
    if (touches.current.size >= 2 && touches.current.has(e.pointerId)) return;

    if (pan.current?.pointerId === e.pointerId) {
      movePan(e);
      return;
    }
    if (
      e.pointerType === 'touch' &&
      !pan.current &&
      !interaction.current &&
      touches.current.size === 1 &&
      panFingers.current.has(e.pointerId)
    ) {
      // Tras un pellizco, el dedo que queda apoyado sigue desplazando.
      beginPan(e, true);
      return;
    }

    const act = interaction.current;
    if (!act) {
      if (wantsHoverCursor(e.pointerType)) {
        const { x, y } = toLogical(e.clientX, e.clientY);
        hover.current = { x, y };
        requestLive();
      } else if (hover.current) {
        hover.current = null;
        requestLive();
      }
      return;
    }
    if (act.pointerId !== e.pointerId) return;

    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    const samples = events.length > 0 ? events : [e.nativeEvent];
    const rect = pageRef.current!.getBoundingClientRect();

    if (act.kind === 'ink') {
      for (const ev of samples) act.points.push(triple(ev, rect));
      const lastPoint = act.points[act.points.length - 1];
      if (Math.hypot(lastPoint[0] - act.holdAt.x, lastPoint[1] - act.holdAt.y) * scaleRef.current > HOLD_TOLERANCE) {
        act.holdAt = { x: lastPoint[0], y: lastPoint[1] };
        act.held = false;
        armHold();
      }
    } else if (act.kind === 'erase') {
      for (const ev of samples) {
        const [x, y] = triple(ev, rect);
        eraseAt(x, y);
      }
    } else if (act.kind === 'lasso') {
      for (const ev of samples) {
        const [x, y] = triple(ev, rect);
        act.polygon.push(x, y);
      }
    } else if (act.kind === 'move') {
      const [x, y] = triple(e);
      const dx = x - act.startX;
      const dy = y - act.startY;
      setPreview({
        strokes: applyToSelection(latest.current.doc.strokes, act.base, (s) => transformStroke(s, { dx, dy })),
        objects: applyToSelection(latest.current.doc.objects, act.baseObjects, (o) => translateObject(o, dx, dy)),
      });
    } else if (act.kind === 'scale') {
      const [x, y] = triple(e);
      const factor = Math.min(10, Math.max(0.1, Math.hypot(x - act.originX, y - act.originY) / act.startDist));
      setPreview({
        strokes: applyToSelection(latest.current.doc.strokes, act.base, (s) =>
          transformStroke(s, { scale: factor, originX: act.originX, originY: act.originY })
        ),
        objects: applyToSelection(latest.current.doc.objects, act.baseObjects, (o) => scaleObject(o, factor, act.originX, act.originY)),
      });
    }
    const [hx, hy] = triple(e, rect);
    hover.current = { x: hx, y: hy };
    requestLive();
  }

  function handlePointerUp(e: React.PointerEvent) {
    if (e.pointerType === 'pen') penNearAt.current = e.timeStamp;
    touches.current.delete(e.pointerId);
    panFingers.current.delete(e.pointerId);
    if (pan.current?.pointerId === e.pointerId) {
      const p = pan.current;
      endPan(e.type !== 'pointercancel', e.timeStamp);
      if (
        e.type !== 'pointercancel' &&
        latest.current.inputMode === 'draw' &&
        !p.started &&
        isTap(Math.hypot(e.clientX - p.startX, e.clientY - p.startY), e.timeStamp - p.startAt) &&
        // El lápiz se acercó entretanto: era la palma.
        e.timeStamp - penNearAt.current >= PALM_WINDOW_MS
      ) {
        handleTap(e.clientX, e.clientY);
      }
    }

    const act = interaction.current;
    if (!act || act.pointerId !== e.pointerId) return;
    finishInteraction(e.type === 'pointercancel');
  }

  /** Selección del lazo y, en «Solo dibujo», su pestaña si es un único objeto. */
  function selectInk(ids: Set<string>) {
    onSelectionChange(ids);
    if (latest.current.inputMode !== 'draw') return;
    const only = ids.size === 1 ? latest.current.doc.objects.find((o) => ids.has(o.id)) : undefined;
    onSelectObject(only?.id ?? null);
  }

  /**
   * Toque con el dedo en «Solo dibujo»: selecciona la forma, gráfica o imagen
   * que hay debajo y abre su pestaña; en el papel vacío, deselecciona. Se
   * resuelve aquí y no en ObjectLayer porque en este modo los objetos no
   * reciben punteros: el dedo tiene que poder desplazar la hoja también
   * encima de ellos, y solo al soltar se sabe que fue un toque.
   */
  function handleTap(clientX: number, clientY: number) {
    const { x, y } = toLogical(clientX, clientY);
    const hit = objectAtPoint(latest.current.doc.objects, x, y, TAP_RADIUS_PX / scaleRef.current);
    onSelectionChange(new Set());
    onSelectObject(hit?.id ?? null);
  }

  /**
   * La página perdió la captura sin `pointerup` (otra app tomó el puntero, el
   * sistema lo canceló sin avisar…): se cierra la interacción igual. Solo
   * cuenta la captura de la propia página: `lostpointercapture` sube desde los
   * hijos (p. ej. al pasar la captura implícita de un dedo a la página).
   */
  function handleLostPointerCapture(e: React.PointerEvent) {
    if (e.target !== pageRef.current) return;
    if (pan.current?.pointerId === e.pointerId) pan.current = null;
    if (interaction.current?.pointerId === e.pointerId) finishInteraction(false);
  }

  /**
   * Cierra la interacción en curso. `cancelled` (pointercancel): el trazo y
   * el borrado se conservan tal como quedaron (el usuario los vio en
   * pantalla); el lazo, mover y escalar se deshacen.
   */
  function finishInteraction(cancelled: boolean) {
    const act = interaction.current;
    if (!act) return;
    interaction.current = null;
    activeInkPointer.current = null;
    const { doc: d, settings: s } = latest.current;

    if (holdTimer.current) clearTimeout(holdTimer.current);

    // Al dibujar o borrar en «Solo dibujo» se deselecciona el objeto, como en
    // los demás modos, pero al terminar (ver handlePointerDownCapture).
    if (latest.current.inputMode === 'draw' && (act.kind === 'ink' || act.kind === 'erase')) onSelectObject(null);

    if (act.kind === 'ink' && (!cancelled || act.points.length > 1)) {
      const points =
        s.ruler && act.points.length > 1
          ? straightPoints(act.points[0], snapLine(act.points[0], act.points[act.points.length - 1]))
          : flattenTriples(act.points);
      const stroke = finalizeStroke(currentStroke(act.tool, s, points));
      commit({ ...d, strokes: [...d.strokes, stroke] });
      // La hoja crece al soltar, no durante el trazo: mientras se dibuja, la
      // captura del puntero sigue registrando los puntos que pasan del borde
      // y, al crecer, el trazo completo queda a la vista.
      growPage(strokeBounds(stroke));
      // Lápiz quieto al final: ofrecer la forma limpia (no con el resaltador).
      if (!cancelled && act.held && s.shapeRecognition && act.tool !== 'highlighter' && !s.ruler) {
        const shape = recognizeShape(stroke.points);
        if (shape) setOffer({ strokeId: stroke.id, shape });
      }
    } else if (act.kind === 'erase') {
      if (act.changed) commit({ strokes: act.working, objects: act.workingObjects });
      setPreview(null);
    } else if (act.kind === 'lasso' && !cancelled) {
      // «Solo dibujo»: tocar con el lazo un objeto (sin rodear nada) lo selecciona.
      const [x0, y0] = act.polygon;
      let reach = 0;
      for (let i = 2; i < act.polygon.length; i += 2) reach = Math.max(reach, Math.hypot(act.polygon[i] - x0, act.polygon[i + 1] - y0));
      const tapped =
        latest.current.inputMode === 'draw' && reach * scaleRef.current < PAN_SLOP_PX
          ? objectAtPoint(d.objects, x0, y0, TAP_RADIUS_PX / scaleRef.current)
          : null;
      const ids = tapped ? [tapped.id] : [
        ...d.strokes.filter((st) => strokeInLasso(st, act.polygon)).map((st) => st.id),
        ...d.objects.filter((o) => objectInLasso(o, act.polygon)).map((o) => o.id),
      ];
      selectInk(new Set(ids));
    } else if ((act.kind === 'move' || act.kind === 'scale') && previewRef.current && !cancelled) {
      const moved = previewRef.current;
      commit({ strokes: moved.strokes, objects: moved.objects });
      const sel = latest.current.selection;
      growPage(
        unionBoxes([
          ...moved.strokes.filter((st) => sel.has(st.id)).map(strokeBounds),
          ...moved.objects.filter((o) => sel.has(o.id)).map(objectBounds),
        ])
      );
      setPreview(null);
    } else {
      setPreview(null);
    }
    requestLive();
  }

  function handlePointerLeave(e: React.PointerEvent) {
    // El lápiz se alejó de la hoja (fuera de alcance o hacia la cinta): los
    // dedos vuelven a desplazar en el acto.
    if (e.pointerType === 'pen' && !interaction.current) penNearAt.current = -Infinity;
    if (!interaction.current) {
      hover.current = null;
      requestLive();
    }
  }

  // ── Selección ───────────────────────────────────────────────
  const selectionBox: Box | null = useMemo(() => {
    if (selection.size === 0) return null;
    const b = unionBoxes([
      ...strokes.filter((s) => selection.has(s.id)).map(strokeBounds),
      ...objects.filter((o) => selection.has(o.id)).map(objectBounds),
    ]);
    return isEmptyBox(b) ? null : b;
  }, [selection, strokes, objects]);

  /**
   * Antes de mover o escalar la selección: un dedo no interrumpe al lápiz que
   * dibuja (palma); cualquier otra interacción abierta es de un puntero que
   * ya se levantó. Devuelve si se puede empezar.
   */
  function claimPointer(e: React.PointerEvent): boolean {
    if (interaction.current) {
      if (e.pointerType === 'touch' && activeInkPointer.current !== 'touch') return false;
      finishInteraction(false);
    }
    if (!capturePointer(e.pointerId)) return false;
    activeInkPointer.current = e.pointerType;
    pan.current = null;
    return true;
  }

  function startMove(e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    const [x, y] = triple(e);
    if (!claimPointer(e)) return;
    interaction.current = {
      kind: 'move',
      pointerId: e.pointerId,
      startX: x,
      startY: y,
      base: selectedStrokes(),
      baseObjects: selectedObjects(),
    };
  }

  function startScale(e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    if (!selectionBox) return;
    const [x, y] = triple(e);
    if (!claimPointer(e)) return;
    const originX = selectionBox.minX;
    const originY = selectionBox.minY;
    interaction.current = {
      kind: 'scale',
      pointerId: e.pointerId,
      originX,
      originY,
      startDist: Math.max(1, Math.hypot(x - originX, y - originY)),
      base: selectedStrokes(),
      baseObjects: selectedObjects(),
    };
  }

  function selectedStrokes() {
    return latest.current.doc.strokes.filter((s) => latest.current.selection.has(s.id));
  }

  function selectedObjects() {
    return latest.current.doc.objects.filter((o) => latest.current.selection.has(o.id));
  }

  function duplicateSelection() {
    const d = latest.current.doc;
    const copies = selectedStrokes().map((s) => transformStroke({ ...s, id: newInkId() }, { dx: 24, dy: 24 }));
    const objectCopies = selectedObjects().map((o) => translateObject({ ...o, id: newInkId() }, 24, 24));
    commit({ strokes: [...d.strokes, ...copies], objects: [...d.objects, ...objectCopies] });
    growPage(unionBoxes([...copies.map(strokeBounds), ...objectCopies.map(objectBounds)]));
    selectInk(new Set([...copies, ...objectCopies].map((s) => s.id)));
  }

  function deleteSelection() {
    const d = latest.current.doc;
    const sel = latest.current.selection;
    commit({ strokes: d.strokes.filter((s) => !sel.has(s.id)), objects: d.objects.filter((o) => !sel.has(o.id)) });
    selectInk(new Set());
  }

  // ── Objetos en modo texto ───────────────────────────────────
  function growFor(o: CanvasObject) {
    growPage(objectBounds(o));
  }

  function updateObject(next: CanvasObject) {
    const d = latest.current.doc;
    commit({ ...d, objects: d.objects.map((o) => (o.id === next.id ? next : o)) });
    growFor(next);
  }

  function createObject(o: CanvasObject) {
    const d = latest.current.doc;
    commit({ ...d, objects: [...d.objects, o] });
    growFor(o);
    onSelectObject(o.id);
    onPlaced();
    // La llamada de texto se crea para escribir en ella.
    if (o.type === 'shape' && o.data.kind === 'callout') onEditText(o.id);
  }

  function toLogicalPoint(clientX: number, clientY: number) {
    return toLogical(clientX, clientY);
  }

  // ── Texto alineado con los renglones ────────────────────────
  const s = paperSpacing;
  const hasMargin = paperType === 'ruled' && settings.paperMargin;
  const textStyle = {
    paddingTop: s * 2,
    paddingBottom: s * 2,
    paddingLeft: hasMargin ? MARGIN_X + 24 : 64,
    paddingRight: 64,
    color: palette.text,
    pointerEvents: mode === 'draw' ? 'none' : 'auto',
    ['--paper-line' as string]: `${s}px`,
    ['--paper-font' as string]: `${Math.round(Math.min(26, Math.max(13, s * 0.56)))}px`,
    ['--paper-text' as string]: palette.text,
  } as React.CSSProperties;

  const cursor =
    mode !== 'draw'
      ? undefined
      : settings.tool === 'lasso'
        ? 'crosshair'
        : settings.tool === 'eraser-area' || settings.tool === 'eraser-stroke'
          ? 'none'
          : 'crosshair';

  // Franja del título, encima de las capas y no dentro del texto: así no
  // desplaza la tinta ya dibujada en páginas existentes. Alto múltiplo del
  // interlineado.
  const titleHeight = Math.ceil(TITLE_MIN_HEIGHT / Math.max(4, s)) * Math.max(4, s);
  const paperStyle = paperBackground(paperType, s, { color: settings.paperColor, margin: hasMargin });

  // Borde izquierdo de la hoja: se centra como si midiera solo la columna del
  // texto (lo que hacía `mx-auto` con la hoja de 960) y lo que crece desborda
  // por la derecha. Depende solo del ancho de la vista y del zoom, nunca del
  // ancho de la hoja: al crecer, lo escrito no salta hacia la izquierda.
  const sheetLeft = Math.max(0, (viewportWidth - OUTER_PADDING_X * 2 - TEXT_COLUMN_WIDTH * scale) / 2);

  return (
    // items-start + margen izquierdo calculado (sheetLeft): si la hoja es más
    // ancha que la vista (zoom, hoja ampliada, tablet, pantalla dividida) se
    // desborda solo por la derecha y se puede desplazar en horizontal. Con
    // items-center se salía por la izquierda, fuera del alcance del scroll.
    // w-max min-w-full: el envoltorio mide lo que mide la hoja (y desborda el
    // scroll) o, si la hoja cabe, todo el ancho.
    <div ref={outerRef} className="w-max min-w-full flex flex-col items-start py-4 sm:py-6 px-2">
      <div
        data-ink-sheet
        className="relative shadow-[0_2px_18px_rgba(0,0,0,0.12)] rounded-sm shrink-0"
        style={{ marginLeft: sheetLeft, width: pageWidth * scale, height: (titleHeight + pageHeight) * scale }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-t-sm"
          style={{
            // El papel del título cubre toda la hoja; su contenido sigue en la
            // columna del texto (el relleno derecho absorbe lo ampliado).
            width: pageWidth,
            height: titleHeight,
            transform: `scale(${scale})`,
            // Como en OneNote, los renglones empiezan debajo del título.
            backgroundColor: palette.background,
            color: palette.text,
            paddingTop: Math.max(16, s * 0.75),
            paddingLeft: hasMargin ? MARGIN_X + 24 : 64,
            paddingRight: 64 + pageWidth - TEXT_COLUMN_WIDTH,
          }}
        >
          {titleBlock}
        </div>
        <div
          ref={pageRef}
          className="note-page absolute left-0 origin-top-left overflow-hidden rounded-b-sm select-text"
          style={{
            top: titleHeight * scale,
            width: pageWidth,
            height: pageHeight,
            transform: `scale(${scale})`,
            // Con el lápiz dibujando («Lápiz y teclado», «Solo dibujo»):
            // `none`, el navegador no desplaza con ningún puntero y el lápiz
            // nunca se comporta como un dedo. El dedo desplaza con beginPan
            // (con inercia) y el pellizco lo hace InkWorkspace. En «Solo
            // texto», desplazamiento nativo (ver pageTouchAction).
            touchAction: pageTouchAction(inputMode),
            cursor,
            ...paperStyle,
          }}
          onPointerDownCapture={handlePointerDownCapture}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handleLostPointerCapture}
          onPointerLeave={handlePointerLeave}
          aria-label={mode === 'draw' ? 'Página en modo dibujo' : undefined}
        >
          {/* Resaltador: debajo del texto, mezclado con el papel. Posición y
              tamaño de los tres <canvas>: los de la ventana (placeCanvas). */}
          <canvas
            ref={highlightCanvas}
            className="absolute left-0 top-0 pointer-events-none"
            style={{ mixBlendMode: settings.paperColor === 'dark' ? 'screen' : 'multiply' }}
            aria-hidden
          />
          {/* Texto (Tiptap): siempre en la columna de 960, aunque la hoja sea
              más ancha (así no se reacomoda). Crece en alto; la página crece con él. */}
          <div ref={textRef} className="absolute left-0 top-0" style={{ ...textStyle, width: TEXT_COLUMN_WIDTH }}>
            {children}
          </div>
          {/* Objetos (formas y gráficas): encima del texto, debajo de la tinta. */}
          <ObjectLayer
            objects={objects}
            mode={mode}
            scale={scale}
            paperText={palette.text}
            // Con el lazo en «Solo dibujo» ya lo señala la caja de la selección.
            selectedId={mode === 'draw' && selectedObjectId !== null && selection.has(selectedObjectId) ? null : selectedObjectId}
            onSelect={onSelectObject}
            onChange={updateObject}
            onCreate={createObject}
            onEdit={onEditObject}
            placing={placing}
            shapeStyle={shapeStyle}
            editingTextId={editingTextId}
            onEditText={onEditText}
            toLogical={toLogicalPoint}
          />
          <canvas
            ref={inkCanvas}
            className="absolute left-0 top-0 pointer-events-none"
            aria-hidden
          />
          <canvas
            ref={liveCanvas}
            className="absolute left-0 top-0 pointer-events-none"
            style={{
              mixBlendMode: settings.tool === 'highlighter' ? (settings.paperColor === 'dark' ? 'screen' : 'multiply') : undefined,
            }}
            aria-hidden
          />

          {inputMode !== 'text' && selectionBox && (
            <>
              <div
                data-ink-ui
                role="group"
                aria-label={`${selection.size} ${selection.size === 1 ? 'elemento seleccionado' : 'elementos seleccionados'}`}
                className="absolute border-2 border-dashed border-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_6%,transparent)] cursor-move"
                style={{
                  left: selectionBox.minX - 4,
                  top: selectionBox.minY - 4,
                  width: selectionBox.maxX - selectionBox.minX + 8,
                  height: selectionBox.maxY - selectionBox.minY + 8,
                  borderWidth: 2 / scale,
                }}
                onPointerDown={startMove}
              >
                <span
                  aria-label="Escalar la selección"
                  className="absolute rounded-full bg-[var(--color-primary)] border-2 border-white cursor-nwse-resize"
                  style={{ width: 18 / scale, height: 18 / scale, right: -9 / scale, bottom: -9 / scale }}
                  onPointerDown={startScale}
                />
              </div>
              <div
                data-ink-ui
                className="absolute flex items-center gap-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-gray-border)] shadow-[var(--shadow-card-hover)] p-1 origin-bottom-left"
                style={{
                  left: selectionBox.minX,
                  top: Math.max(0, selectionBox.minY - 8 - 48 / scale),
                  transform: `scale(${1 / scale})`,
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={duplicateSelection}
                  className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-md text-sm text-[var(--color-text)] hover:bg-[var(--color-gray-light)]"
                >
                  <Copy size={14} /> Duplicar
                </button>
                <button
                  type="button"
                  onClick={deleteSelection}
                  className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-md text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15"
                >
                  <Trash2 size={14} /> Eliminar
                </button>
              </div>
            </>
          )}

          {offer && <ShapeOfferChip offer={offer} doc={doc} scale={scale} onAccept={acceptOffer} onDismiss={() => setOffer(null)} />}
        </div>
      </div>
      {inputMode === 'draw' && (
        <p className="hidden pointer-coarse:block text-meta mt-2 self-center text-center">
          {settings.touchDraw
            ? 'Solo dibujo: el dedo también dibuja. Usa dos dedos para desplazarte y pellizca para hacer zoom. Con el lazo, toca una forma para cambiarla.'
            : 'Solo dibujo: el lápiz dibuja y el dedo desplaza la hoja. Toca una forma con el dedo para cambiarla y pellizca para hacer zoom.'}
        </p>
      )}
    </div>
  );
}

/** «¿Convertir en rectángulo?» junto al trazo recién dibujado. */
function ShapeOfferChip({
  offer,
  doc,
  scale,
  onAccept,
  onDismiss,
}: {
  offer: ShapeOffer;
  doc: CanvasDoc;
  scale: number;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const stroke = doc.strokes.find((s) => s.id === offer.strokeId);
  if (!stroke) return null;
  const b = strokeBounds(stroke);
  const label = SHAPE_LABELS[offer.shape.kind === 'line' ? 'line' : offer.shape.kind].toLowerCase();
  return (
    <div
      data-ink-ui
      role="status"
      className="absolute flex items-center gap-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-gray-border)] shadow-[var(--shadow-card-hover)] p-1 origin-top-left"
      style={{ left: b.minX, top: b.maxY + 8 / scale, transform: `scale(${1 / scale})` }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onAccept}
        className="inline-flex items-center gap-1.5 px-3 h-9 pointer-coarse:h-11 rounded-full text-sm font-medium text-[var(--color-on-primary)] bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)]"
      >
        <Shapes size={14} /> Convertir en {label}
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Mantener el trazo a mano"
        title="Mantener el trazo a mano"
        className="inline-flex items-center justify-center w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 rounded-full text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]"
      >
        <X size={15} />
      </button>
    </div>
  );
}

/**
 * Al empezar a dibujar se cierra el teclado en pantalla: en «Solo dibujo»
 * siempre (el teclado no actúa sobre la hoja) y en «Lápiz y teclado» solo si
 * el teclado virtual está abierto (la vista visible encoge). Con un teclado
 * físico el editor conserva el foco y se sigue escribiendo mientras se dibuja.
 */
function hideKeyboardWhileDrawing(mode: InputMode) {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || !el.isContentEditable) return;
  const vv = window.visualViewport;
  const virtualKeyboard = vv !== null && window.innerHeight - vv.height > 120;
  if (mode === 'draw' || virtualKeyboard) el.blur();
}

/** Trazo con la herramienta y los ajustes actuales. */
function currentStroke(tool: InkStroke['tool'], s: InkSettings, points: number[]): InkStroke {
  return {
    id: newInkId(),
    tool,
    color: s.color,
    size: s.sizes[tool],
    opacity: tool === 'pencil' || tool === 'highlighter' ? s.opacities[tool] : 1,
    points,
  };
}

/** Sustituye en `all` los trazos de `base` por su versión transformada. */
function applyToSelection<T extends { id: string }>(all: T[], base: T[], fn: (s: T) => T): T[] {
  const transformed = new Map(base.map((s) => [s.id, fn(s)]));
  return all.map((s) => transformed.get(s.id) ?? s);
}

