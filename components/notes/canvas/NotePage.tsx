'use client';

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Copy, Shapes, Trash2, X } from 'lucide-react';
import type { CanvasObject, InkStroke, PaperType, ShapeData, ShapeKind } from '@/lib/types';
import { createShape, SHAPE_LABELS } from '@/lib/canvas/objects';
import { eraseObjects, lineFromEndpoints as lineBox, objectBounds, objectInLasso, scaleObject, translateObject } from '@/lib/canvas/transform';
import { recognizeShape, type RecognizedShape } from '@/lib/ink/recognize';
import { ObjectLayer } from './objects/ObjectLayer';
import { PAGE_WIDTH, clampPressure, flattenTriples, type Triple } from '@/lib/ink/points';
import { isEmptyBox, snapLine, straightPoints, strokeBounds, strokeInLasso, transformStroke, unionBoxes, type Box } from '@/lib/ink/geometry';
import { eraseArea, eraseWholeStrokes } from '@/lib/ink/eraser';
import { finalizeStroke } from '@/lib/ink/simplify';
import { isInkTool, type DrawTool } from '@/lib/ink/tools';
import { routePointer, type InputMode } from '@/lib/ink/input';
import { newInkId } from '@/lib/ink/ids';
import { MARGIN_X, PAPER_PALETTE, paperBackground } from '../paper';
import { canvasResolution, drawStroke, prepareCanvas } from './render';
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
  pageHeight: number;
  growPageTo: (height: number) => void;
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
}

/** Tras soltar el lápiz quieto, la oferta de convertir en forma dura esto. */
const OFFER_MS = 6000;
/** Tiempo con el lápiz quieto al final del trazo para ofrecer la forma. */
const HOLD_MS = 500;
const HOLD_TOLERANCE = 3;

/** Margen que se deja bajo lo último escrito o dibujado antes de crecer. */
const GROW_MARGIN = 240;
const GROW_STEP = 480;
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
  | { kind: 'erase'; pointerId: number; whole: boolean; working: InkStroke[]; workingObjects: CanvasObject[]; changed: boolean }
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
 * Una página de cuaderno: un lienzo de ancho lógico fijo (PAGE_WIDTH) que se
 * escala con CSS para caber en pantalla. Texto, tinta y objetos comparten esas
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
  commit,
  pageHeight,
  growPageTo,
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

  // Lo que leen los manejadores de eventos: siempre el valor actual, nunca el
  // de un closure congelado.
  const latest = useRef({ doc, settings, inputMode, pageHeight, selection });
  useEffect(() => {
    latest.current = { doc, settings, inputMode, pageHeight, selection };
    scaleRef.current = scale;
  });

  const palette = PAPER_PALETTE[settings.paperColor];
  const strokes = preview?.strokes ?? doc.strokes;
  const objects = preview?.objects ?? doc.objects;
  /** Los objetos se manipulan salvo en «Solo dibujo». */
  const mode: EditMode = inputMode === 'draw' ? 'draw' : 'text';

  // Con `touch-action: pan-x pan-y` (modos auto y texto), Chrome para Android
  // también desplaza la hoja con el lápiz y corta el trazo con un
  // `pointercancel`. Mientras el lápiz dibuja se cancelan sus eventos táctiles.
  // Escuchas nativas y no pasivas: las props de React son pasivas. El
  // `pointerdown` (que asigna activeInkPointer) llega antes que `touchstart`.
  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    function block(e: TouchEvent) {
      if (activeInkPointer.current === 'pen' && e.cancelable) e.preventDefault();
    }
    el.addEventListener('touchstart', block, { passive: false });
    el.addEventListener('touchmove', block, { passive: false });
    return () => {
      el.removeEventListener('touchstart', block);
      el.removeEventListener('touchmove', block);
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      visibleCenter() {
        const scroller = outerRef.current?.closest('[data-ink-scroll]') as HTMLElement | null;
        const page = pageRef.current;
        if (!scroller || !page) return { x: PAGE_WIDTH / 2, y: 300 };
        const s = scroller.getBoundingClientRect();
        const p = page.getBoundingClientRect();
        const cx = (Math.max(s.left, p.left) + Math.min(s.right, p.right)) / 2;
        const cy = (Math.max(s.top, p.top) + Math.min(s.bottom, p.bottom)) / 2;
        return {
          x: Math.min(PAGE_WIDTH - 40, Math.max(40, (cx - p.left) / scaleRef.current)),
          y: Math.max(40, (cy - p.top) / scaleRef.current),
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

  // ── La página crece con el texto ────────────────────────────
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const needed = el.offsetHeight + GROW_MARGIN;
      if (needed > latest.current.pageHeight) growPageTo(needed + GROW_STEP / 2);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [growPageTo]);

  // ── Capas estáticas ─────────────────────────────────────────
  const resolution = canvasResolution(PAGE_WIDTH, pageHeight, renderScale);
  useEffect(() => {
    const ink = inkCanvas.current && prepareCanvas(inkCanvas.current, PAGE_WIDTH, pageHeight, resolution);
    const hl = highlightCanvas.current && prepareCanvas(highlightCanvas.current, PAGE_WIDTH, pageHeight, resolution);
    for (const s of strokes) {
      if (s.tool === 'highlighter') {
        if (hl) drawStroke(hl, s);
      } else if (ink) {
        drawStroke(ink, s);
      }
    }
  }, [strokes, pageHeight, resolution]);

  // ── Trazo en curso / cursor del borrador / lazo ─────────────
  const drawLive = useCallback(() => {
    frame.current = null;
    const canvas = liveCanvas.current;
    if (!canvas) return;
    const ctx = prepareCanvas(canvas, PAGE_WIDTH, latest.current.pageHeight, canvasResolution(PAGE_WIDTH, latest.current.pageHeight, scaleRef.current));
    if (!ctx) return;
    const act = interaction.current;
    const { settings: s } = latest.current;

    if (act?.kind === 'ink') {
      const points =
        s.ruler && act.points.length > 1
          ? straightPoints(act.points[0], snapLine(act.points[0], act.points[act.points.length - 1]))
          : flattenTriples(act.points);
      drawStroke(ctx, currentStroke(act.tool, s, points), false);
    } else if (act?.kind === 'lasso' && act.polygon.length >= 4) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5 / scaleRef.current;
      ctx.strokeStyle = '#67b31f';
      ctx.fillStyle = 'rgba(103, 179, 31, 0.08)';
      ctx.beginPath();
      ctx.moveTo(act.polygon[0], act.polygon[1]);
      for (let i = 2; i < act.polygon.length; i += 2) ctx.lineTo(act.polygon[i], act.polygon[i + 1]);
      ctx.closePath();
      ctx.fill();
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
    }
  }, []);

  const requestLive = useCallback(() => {
    if (frame.current === null) frame.current = requestAnimationFrame(drawLive);
  }, [drawLive]);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  // ── Coordenadas ─────────────────────────────────────────────
  function toLogical(clientX: number, clientY: number) {
    const rect = pageRef.current!.getBoundingClientRect();
    return { x: (clientX - rect.left) / scaleRef.current, y: (clientY - rect.top) / scaleRef.current };
  }

  function triple(e: PointerEvent | React.PointerEvent): Triple {
    const { x, y } = toLogical(e.clientX, e.clientY);
    // Solo el lápiz informa presión real; ratón y dedo, 0,5 constante.
    const pressure = e.pointerType === 'pen' ? clampPressure(e.pressure || 0.5) : 0.5;
    return [x, y, pressure];
  }

  /** El puntero puede dibujar en el modo actual: entonces se pinta el cursor del borrador. */
  function canHover(pointerType: string) {
    const m = latest.current.inputMode;
    return m === 'draw' ? pointerType !== 'touch' : m === 'auto' && pointerType === 'pen';
  }

  /** Se descarta lo que estuviera haciendo el puntero activo (p. ej. al apoyar un segundo dedo). */
  function cancelInteraction() {
    interaction.current = null;
    activeInkPointer.current = null;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    setPreview(null);
    requestLive();
  }

  // ── Eventos de puntero ──────────────────────────────────────
  function beginInteraction(e: React.PointerEvent, toolOverride?: DrawTool) {
    const { doc: d, settings: s } = latest.current;
    const tool = toolOverride ?? s.tool;
    const p = triple(e);
    activeInkPointer.current = e.pointerType;
    pageRef.current?.setPointerCapture(e.pointerId);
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
      };
      eraseAt(p[0], p[1]);
    } else if (isInkTool(tool)) {
      interaction.current = { kind: 'ink', pointerId: e.pointerId, tool, points: [p], holdAt: { x: p[0], y: p[1] }, held: false };
      armHold();
    }
    hover.current = { x: p[0], y: p[1] };
    requestLive();
  }

  function eraseAt(x: number, y: number) {
    const act = interaction.current;
    if (act?.kind !== 'erase') return;
    const r = latest.current.settings.eraserSize / 2;
    const res = act.whole ? eraseWholeStrokes(act.working, x, y, r) : eraseArea(act.working, x, y, r, newInkId);
    // Las formas no se pueden partir: con cualquiera de los dos borradores se
    // quitan enteras al tocar su contorno (o su interior si tienen relleno).
    const objs = eraseObjects(act.workingObjects, x, y, r);
    if (res.changed || objs.changed) {
      act.working = res.strokes;
      act.workingObjects = objs.objects;
      act.changed = true;
      setPreview({ strokes: res.strokes, objects: objs.objects });
    }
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
   * - `text` / `object`: se deja pasar al editor (cursor, selección,
   *   desplazamiento nativo) o a la capa de objetos.
   * - `gesture`: segundo dedo. Se cancela lo que hacía el primero; el zoom y
   *   el desplazamiento los hace el pellizco de InkWorkspace.
   */
  function handlePointerDownCapture(e: React.PointerEvent) {
    const { inputMode: m } = latest.current;
    if (e.pointerType === 'pen') onPenDetected();
    const target = e.target as Element;
    // Controles propios de la tinta (caja del lazo, «Convertir en forma»):
    // los manejan sus propios onPointerDown.
    if (target.closest('[data-ink-ui]')) return;

    const onObject = target.closest('[data-canvas-object]') !== null;
    if (e.pointerType === 'touch') {
      // El primer dedo de un gesto nuevo: lo que quedara apuntado es de un
      // gesto que el navegador canceló sin avisar a la página.
      if (e.isPrimary) touches.current.clear();
    }
    const activeTouches = e.pointerType === 'touch' ? touches.current.size : 0;
    if (e.pointerType === 'touch') touches.current.add(e.pointerId);

    const route = routePointer({
      inputMode: m,
      pointerType: e.pointerType,
      buttons: e.buttons,
      onObject,
      activeTouches,
      placing: placing !== null,
      touchDraws: latest.current.settings.touchDraw,
    });

    if (route === 'gesture') {
      const act = interaction.current;
      if (act && touches.current.has(act.pointerId)) cancelInteraction();
      return;
    }

    if (m !== 'draw' && !onObject) {
      // Tocar fuera de los objetos los deselecciona. Si se estaba escribiendo
      // en una forma, primero se confirma su texto (blur síncrono).
      if (editingTextId && document.activeElement instanceof HTMLElement) document.activeElement.blur();
      onSelectObject(null);
    }

    if (route !== 'ink' && route !== 'eraser') return;
    if (interaction.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    beginInteraction(e, route === 'eraser' ? 'eraser-stroke' : undefined);
  }

  function handlePointerMove(e: React.PointerEvent) {
    // Con dos o más dedos el gesto es de InkWorkspace.
    if (touches.current.size >= 2 && touches.current.has(e.pointerId)) return;

    const act = interaction.current;
    if (!act) {
      if (canHover(e.pointerType)) {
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

    if (act.kind === 'ink') {
      for (const ev of samples) act.points.push(triple(ev));
      const lastPoint = act.points[act.points.length - 1];
      if (Math.hypot(lastPoint[0] - act.holdAt.x, lastPoint[1] - act.holdAt.y) * scaleRef.current > HOLD_TOLERANCE) {
        act.holdAt = { x: lastPoint[0], y: lastPoint[1] };
        act.held = false;
        armHold();
      }
    } else if (act.kind === 'erase') {
      for (const ev of samples) {
        const [x, y] = triple(ev);
        eraseAt(x, y);
      }
    } else if (act.kind === 'lasso') {
      for (const ev of samples) {
        const [x, y] = triple(ev);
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
    const [hx, hy] = triple(e);
    hover.current = { x: hx, y: hy };
    requestLive();
  }

  function handlePointerUp(e: React.PointerEvent) {
    touches.current.delete(e.pointerId);

    const act = interaction.current;
    if (!act || act.pointerId !== e.pointerId) return;
    interaction.current = null;
    activeInkPointer.current = null;
    const { doc: d, settings: s, pageHeight: h } = latest.current;
    const cancelled = e.type === 'pointercancel';

    if (holdTimer.current) clearTimeout(holdTimer.current);

    if (act.kind === 'ink' && !cancelled) {
      const points =
        s.ruler && act.points.length > 1
          ? straightPoints(act.points[0], snapLine(act.points[0], act.points[act.points.length - 1]))
          : flattenTriples(act.points);
      const stroke = finalizeStroke(currentStroke(act.tool, s, points));
      commit({ ...d, strokes: [...d.strokes, stroke] });
      const bottom = strokeBounds(stroke).maxY;
      if (bottom + GROW_MARGIN > h) growPageTo(bottom + GROW_STEP);
      // Lápiz quieto al final: ofrecer la forma limpia (no con el resaltador).
      if (act.held && s.shapeRecognition && act.tool !== 'highlighter' && !s.ruler) {
        const shape = recognizeShape(stroke.points);
        if (shape) setOffer({ strokeId: stroke.id, shape });
      }
    } else if (act.kind === 'erase') {
      if (act.changed && !cancelled) commit({ strokes: act.working, objects: act.workingObjects });
      setPreview(null);
    } else if (act.kind === 'lasso' && !cancelled) {
      const ids = [
        ...d.strokes.filter((st) => strokeInLasso(st, act.polygon)).map((st) => st.id),
        ...d.objects.filter((o) => objectInLasso(o, act.polygon)).map((o) => o.id),
      ];
      onSelectionChange(new Set(ids));
    } else if ((act.kind === 'move' || act.kind === 'scale') && previewRef.current && !cancelled) {
      const moved = previewRef.current;
      commit({ strokes: moved.strokes, objects: moved.objects });
      const sel = latest.current.selection;
      const bottom = unionBoxes([
        ...moved.strokes.filter((st) => sel.has(st.id)).map(strokeBounds),
        ...moved.objects.filter((o) => sel.has(o.id)).map(objectBounds),
      ]).maxY;
      if (bottom + GROW_MARGIN > h) growPageTo(bottom + GROW_STEP);
      setPreview(null);
    } else {
      setPreview(null);
    }
    requestLive();
  }

  function handlePointerLeave() {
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

  function startMove(e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    const [x, y] = triple(e);
    activeInkPointer.current = e.pointerType;
    pageRef.current?.setPointerCapture(e.pointerId);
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
    activeInkPointer.current = e.pointerType;
    pageRef.current?.setPointerCapture(e.pointerId);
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
    onSelectionChange(new Set([...copies, ...objectCopies].map((s) => s.id)));
  }

  function deleteSelection() {
    const d = latest.current.doc;
    const sel = latest.current.selection;
    commit({ strokes: d.strokes.filter((s) => !sel.has(s.id)), objects: d.objects.filter((o) => !sel.has(o.id)) });
    onSelectionChange(new Set());
  }

  // ── Objetos en modo texto ───────────────────────────────────
  function growFor(o: CanvasObject) {
    const bottom = objectBounds(o).maxY;
    if (bottom + GROW_MARGIN > latest.current.pageHeight) growPageTo(bottom + GROW_STEP);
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

  return (
    // items-start + mx-auto en la hoja: si la hoja es más ancha que la vista
    // (zoom, tablet, pantalla dividida) se desborda solo por la derecha y se
    // puede desplazar en horizontal. Con items-center se salía por la
    // izquierda, fuera del alcance del scroll.
    // w-max min-w-full: el envoltorio mide lo que mide la hoja (y desborda el
    // scroll al hacer zoom) o, si la hoja cabe, todo el ancho para centrarla.
    <div ref={outerRef} className="w-max min-w-full flex flex-col items-start py-4 sm:py-6 px-2">
      <div
        data-ink-sheet
        className="relative mx-auto shadow-[0_2px_18px_rgba(0,0,0,0.12)] rounded-sm shrink-0"
        style={{ width: PAGE_WIDTH * scale, height: (titleHeight + pageHeight) * scale }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-t-sm"
          style={{
            width: PAGE_WIDTH,
            height: titleHeight,
            transform: `scale(${scale})`,
            // Como en OneNote, los renglones empiezan debajo del título.
            backgroundColor: palette.background,
            color: palette.text,
            paddingTop: Math.max(16, s * 0.75),
            paddingLeft: hasMargin ? MARGIN_X + 24 : 64,
            paddingRight: 64,
          }}
        >
          {titleBlock}
        </div>
        <div
          ref={pageRef}
          className="note-page absolute left-0 origin-top-left overflow-hidden rounded-b-sm select-text"
          style={{
            top: titleHeight * scale,
            width: PAGE_WIDTH,
            height: pageHeight,
            transform: `scale(${scale})`,
            // pan-x pan-y: el dedo desplaza en ambos ejes (con inercia) y el
            // pellizco no hace zoom del navegador; lo hace InkWorkspace.
            // En «Solo dibujo» el dedo también desplaza, salvo con «Dibujar
            // con el dedo»; el lápiz no desplaza porque NotePage cancela sus
            // eventos táctiles mientras dibuja.
            touchAction: mode === 'draw' && settings.touchDraw ? 'none' : 'pan-x pan-y',
            cursor,
            ...paperStyle,
          }}
          onPointerDownCapture={handlePointerDownCapture}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          aria-label={mode === 'draw' ? 'Página en modo dibujo' : undefined}
        >
          {/* Resaltador: debajo del texto, mezclado con el papel. */}
          <canvas
            ref={highlightCanvas}
            className="absolute left-0 top-0 pointer-events-none"
            style={{ width: PAGE_WIDTH, height: pageHeight, mixBlendMode: settings.paperColor === 'dark' ? 'screen' : 'multiply' }}
            aria-hidden
          />
          {/* Texto (Tiptap). Crece en alto; la página crece con él. */}
          <div ref={textRef} className="absolute left-0 top-0 w-full" style={textStyle}>
            {children}
          </div>
          {/* Objetos (formas y gráficas): encima del texto, debajo de la tinta. */}
          <ObjectLayer
            objects={objects}
            mode={mode}
            scale={scale}
            paperText={palette.text}
            selectedId={mode === 'text' ? selectedObjectId : null}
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
            style={{ width: PAGE_WIDTH, height: pageHeight }}
            aria-hidden
          />
          <canvas
            ref={liveCanvas}
            className="absolute left-0 top-0 pointer-events-none"
            style={{
              width: PAGE_WIDTH,
              height: pageHeight,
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
                className="absolute border-2 border-dashed border-[#67b31f] bg-[rgba(103,179,31,0.06)] cursor-move"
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
                  className="absolute rounded-full bg-[#67b31f] border-2 border-white cursor-nwse-resize"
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
            ? 'Solo dibujo: el dedo también dibuja. Usa dos dedos para desplazarte y pellizca para hacer zoom.'
            : 'Solo dibujo: el lápiz dibuja y el dedo desplaza la hoja. Pellizca con dos dedos para hacer zoom.'}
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
        className="inline-flex items-center gap-1.5 px-3 h-9 pointer-coarse:h-11 rounded-full text-sm font-medium text-white bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)]"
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

