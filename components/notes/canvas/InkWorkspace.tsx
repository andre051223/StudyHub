'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, Grid3x3, Image as ImageIcon, Minus, PanelBottom, PanelTop, PenLine, Plus, Shapes } from 'lucide-react';
import { toast } from 'sonner';
import type { CanvasObject, NoteCanvas, PaperType, ShapeKind } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { updatePaperSchema } from '@/lib/api/schemas';
import { createCartesian, createChart, createImage, objectsSearchText } from '@/lib/canvas/objects';
import { imagesFromTransfer, measureImage, resolveImageSource, type ImageSource, type InsertImages } from './images';
import { objectBounds, translateObject } from '@/lib/canvas/transform';
import { unionBoxes } from '@/lib/ink/geometry';
import { canExpand, canTrim, contentBounds } from '@/lib/ink/page';
import { newInkId } from '@/lib/ink/ids';
import { cn } from '@/lib/utils';
import { Divider } from '../editor/ribbon';
import { NotePage, type NotePageHandle } from './NotePage';
import { PenToolbar } from './PenToolbar';
import { PaperMenu } from './PaperMenu';
import { PageSizeMenu } from './PageSizeMenu';
import { clampPageZoom, MAX_PAGE_ZOOM, MIN_PAGE_ZOOM, useInkSettings, type ShapeStyle } from './useInkSettings';
import { TEXT_COLUMN_WIDTH } from '@/lib/ink/points';
import { useCanvasPersistence, type CanvasDoc, type SaveStatus } from './useCanvasPersistence';
import { InputModeSelector } from './InputModeSelector';
import { nextInputMode, type InputMode } from '@/lib/ink/input';
import { createPortal } from 'react-dom';
import { InsertObjectsGroup, ObjectToolbar } from './objects/ObjectToolbar';
import { CartesianEditorModal, ChartEditorModal } from './objects/ObjectEditors';

const NO_SELECTION: Set<string> = new Set();

export interface RibbonTextTab {
  id: string;
  label: string;
  icon: React.ReactNode;
  content: React.ReactNode;
  /** Pestaña que solo aparece en un contexto (p. ej. «Tabla»). */
  contextual?: boolean;
}

const DRAW_TAB = 'draw';
const INSERT_TAB = 'insert';
const OBJECT_TAB = 'object';

const OBJECT_TAB_LABELS: Record<CanvasObject['type'], string> = { shape: 'Forma', chart: 'Gráfica', cartesian: 'Plano', image: 'Imagen' };
const OBJECT_TAB_ICONS: Record<CanvasObject['type'], React.ReactNode> = {
  shape: <Shapes size={15} />,
  chart: <BarChart3 size={15} />,
  cartesian: <Grid3x3 size={15} />,
  image: <ImageIcon size={15} />,
};

/** Niveles de los botones de zoom. */
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
/**
 * Con al menos este ancho disponible (tablet, pantalla dividida) «ajustar al
 * ancho» no baja de MIN_TABLET_FIT: la letra seguiría siendo legible y la
 * hoja se desplaza en horizontal. En un teléfono sí se ajusta al ancho.
 */
const TABLET_WIDTH = 480;
const MIN_TABLET_FIT = 0.75;
/** Cuánto deben abrirse o cerrarse dos dedos (px) para que el gesto sea zoom y no desplazamiento. */
const PINCH_DEAD_ZONE_PX = 40;
/** Relleno horizontal de NotePage (px-2) más un margen. */
const PAGE_GUTTER = 24;

function fitScale(available: number): number {
  const fit = available / TEXT_COLUMN_WIDTH;
  const floor = available >= TABLET_WIDTH ? MIN_TABLET_FIT : 0.3;
  return Math.min(1, Math.max(floor, fit));
}

/** Posición de la hoja dentro del contenido desplazable del contenedor. */
function sheetOffset(scroller: HTMLElement): { left: number; top: number } {
  const sheet = scroller.querySelector('[data-ink-sheet]');
  if (!sheet) return { left: 0, top: 0 };
  const s = sheet.getBoundingClientRect();
  const c = scroller.getBoundingClientRect();
  return { left: s.left - c.left + scroller.scrollLeft, top: s.top - c.top + scroller.scrollTop };
}

/**
 * Deja el punto lógico (lx, ly) de la hoja bajo el punto (midX, midY) del
 * contenedor: `scroll = desplazamiento de la hoja + punto lógico · escala − punto medio`.
 */
function applyAnchor(scroller: HTMLElement, scale: number, a: { lx: number; ly: number; midX: number; midY: number }) {
  const off = sheetOffset(scroller);
  scroller.scrollLeft = off.left + a.lx * scale - a.midX;
  scroller.scrollTop = off.top + a.ly * scale - a.midY;
}

interface Props {
  noteId: string;
  userId: string;
  initialCanvas: NoteCanvas | null;
  initialPaperType: PaperType;
  initialPaperSpacing: number;
  /**
   * Pestañas de la cinta que trabajan sobre el texto («Inicio», «Insertar» y
   * la contextual «Tabla»). Con cualquiera de ellas activa la página está en
   * modo texto; «Dibujar» y la contextual del objeto las añade este componente.
   */
  textTabs: RibbonTextTab[];
  /** Título y fecha: se escriben en la esquina superior izquierda del papel. */
  header: React.ReactNode;
  /** Capa de texto: <EditorContent />. */
  children: React.ReactNode;
  onStatusChange: (status: SaveStatus) => void;
  /** Texto de formas y gráficas, para que la búsqueda los encuentre. */
  onObjectsTextChange: (text: string) => void;
  /** Última capa modificada (lo comparte NoteEditor, que apunta «text»). */
  lastLayerRef: React.RefObject<'ink' | 'text' | null>;
  /** Hueco de la barra superior donde va el selector de modo de entrada. */
  modeSlot?: HTMLElement | null;
  /**
   * Aquí InkWorkspace deja su función para insertar imágenes flotantes: la
   * usa el botón «Insertar › Imagen» de NoteEditor.
   */
  imageInsertRef?: React.RefObject<InsertImages | null>;
}

/**
 * Área de trabajo de una página: cinta con pestañas «Inicio», «Dibujar»,
 * «Insertar» y las contextuales «Tabla» y «Forma» / «Gráfica», menú de papel
 * y la página con sus capas. La cinta se puede fijar arriba o abajo.
 *
 * La pestaña **no** es el modo: «Dibujar» solo muestra las herramientas de
 * lápiz e «Inicio» / «Insertar» las de texto. Qué hace cada puntero lo decide
 * el modo de entrada (`settings.inputMode`, `lib/ink/input.ts`): en «Lápiz y
 * teclado» el lápiz dibuja y el teclado escribe a la vez. Ctrl+Z / Ctrl+Y
 * deshacen la última capa modificada (tinta u objetos con su pila propia,
 * texto con la de Tiptap).
 *
 * Se carga con next/dynamic y `ssr: false`: todo aquí depende del navegador
 * (canvas, Pointer Events, localStorage).
 */
export default function InkWorkspace({
  noteId,
  userId,
  initialCanvas,
  initialPaperType,
  initialPaperSpacing,
  textTabs,
  header,
  children,
  onStatusChange,
  onObjectsTextChange,
  lastLayerRef,
  modeSlot,
  imageInsertRef,
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const { settings, update, pickColor } = useInkSettings();
  const ink = useCanvasPersistence(noteId, userId, initialCanvas);
  const { status, undo, redo, doc } = ink;
  const inputMode = settings.inputMode;

  // Ctrl+Z en «Lápiz y teclado» deshace lo último hecho: cada cambio de la
  // tinta o de los objetos apunta aquí la capa «ink» (el texto apunta «text»
  // desde el onUpdate de Tiptap, en NoteEditor).
  const inkCommit = ink.commit;
  const commit = useCallback(
    (next: CanvasDoc) => {
      lastLayerRef.current = 'ink';
      inkCommit(next);
    },
    [inkCommit, lastLayerRef]
  );
  const pageApi = useRef<NotePageHandle>(null);

  const [selectedTab, setSelectedTab] = useState<string>(textTabs[0]?.id ?? DRAW_TAB);
  const [selection, setSelection] = useState<Set<string>>(() => new Set());
  const [paperType, setPaperType] = useState(initialPaperType);
  const [paperSpacing, setPaperSpacing] = useState(initialPaperSpacing);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [placing, setPlacing] = useState<ShapeKind | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [dataEditorId, setDataEditorId] = useState<string | null>(null);
  /** Pestaña a la que se vuelve al deseleccionar el objeto. */
  const [returnTab, setReturnTab] = useState<string>(textTabs[0]?.id ?? DRAW_TAB);

  // En todos los modos: en «Solo dibujo» se selecciona tocando con el dedo o
  // con el lazo (NotePage).
  const selectedObject = doc.objects.find((o) => o.id === selectedObjectId) ?? null;
  const dataEditorObject = doc.objects.find((o) => o.id === dataEditorId) ?? null;

  useEffect(() => onStatusChange(status), [status, onStatusChange]);

  // ── Zoom y ajuste al ancho ──────────────────────────────────
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  /** Ancho de la vista: NotePage fija con él el borde izquierdo de la hoja. */
  const [viewportWidth, setViewportWidth] = useState(0);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      setFit(fitScale(el.clientWidth - PAGE_GUTTER));
      setViewportWidth(el.clientWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const committedScale = settings.pageZoom ?? fit;
  /**
   * Escala durante el pellizco. Vive aquí y no en los ajustes: cada
   * `update({ pageZoom })` escribe en localStorage y recalcula la resolución
   * de los tres <canvas>, así que solo se confirma al soltar.
   */
  const [liveScale, setLiveScale] = useState<number | null>(null);
  const scale = liveScale ?? committedScale;
  const setScale = useCallback((next: number | null) => update({ pageZoom: next === null ? null : clampPageZoom(next) }), [update]);

  const scaleRef = useRef(scale);
  useEffect(() => {
    scaleRef.current = scale;
  });

  /** Punto lógico de la hoja que debe quedar bajo el punto medio de los dedos. */
  const anchorRef = useRef<{ lx: number; ly: number; midX: number; midY: number } | null>(null);
  const pinchRef = useRef<{ startDist: number; startScale: number; zooming: boolean } | null>(null);
  const liveScaleRef = useRef<number | null>(null);

  // Al cambiar el zoom: con pellizco, el punto bajo los dedos se queda bajo
  // los dedos; con los botones, se conserva el centro de la vista.
  const previousScale = useRef(scale);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const prev = previousScale.current;
    previousScale.current = scale;
    if (!el || prev === scale) return;
    if (anchorRef.current) {
      applyAnchor(el, scale, anchorRef.current);
      if (!pinchRef.current) anchorRef.current = null;
      return;
    }
    const ratio = scale / prev;
    const cx = el.scrollLeft + el.clientWidth / 2;
    const cy = el.scrollTop + el.clientHeight / 2;
    el.scrollLeft = cx * ratio - el.clientWidth / 2;
    el.scrollTop = cy * ratio - el.clientHeight / 2;
  }, [scale]);

  // ── Pellizco con dos dedos (en todos los modos) ─────────────
  // Con escuchas táctiles nativas y no pasivas: con `touch-action: pan-x
  // pan-y` el navegador se queda el desplazamiento y envía `pointercancel` a
  // los Pointer Events en cuanto los dedos se mueven, mientras que los
  // `touchmove` siguen llegando y se pueden cancelar. El lápiz (touchType
  // «stylus») no cuenta como dedo: apoyar la palma mientras se dibuja no
  // hace zoom.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const fingers = (e: TouchEvent) =>
      Array.from(e.touches).filter((t) => (t as Touch & { touchType?: string }).touchType !== 'stylus');
    const midpoint = (a: Touch, b: Touch) => {
      const r = el.getBoundingClientRect();
      return { midX: (a.clientX + b.clientX) / 2 - r.left, midY: (a.clientY + b.clientY) / 2 - r.top };
    };

    function begin(a: Touch, b: Touch) {
      const s = scaleRef.current;
      const { midX, midY } = midpoint(a, b);
      const off = sheetOffset(el!);
      pinchRef.current = { startDist: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), startScale: s, zooming: false };
      anchorRef.current = { lx: (el!.scrollLeft + midX - off.left) / s, ly: (el!.scrollTop + midY - off.top) / s, midX, midY };
    }

    function onStart(e: TouchEvent) {
      const f = fingers(e);
      if (f.length === 2) begin(f[0], f[1]);
    }

    function onMove(e: TouchEvent) {
      const f = fingers(e);
      if (f.length < 2) return;
      if (!pinchRef.current) begin(f[0], f[1]);
      const pinch = pinchRef.current!;
      const anchor = anchorRef.current!;
      if (e.cancelable) e.preventDefault();
      Object.assign(anchor, midpoint(f[0], f[1]));
      const dist = Math.hypot(f[0].clientX - f[1].clientX, f[0].clientY - f[1].clientY);
      // Zona muerta: al desplazar con dos dedos la distancia entre ellos
      // varía un poco y antes eso ya hacía zoom. Solo se entra en zoom si los
      // dedos se abren o se cierran de verdad; desde ahí se mide sin salto.
      if (!pinch.zooming) {
        if (Math.abs(dist - pinch.startDist) < PINCH_DEAD_ZONE_PX) {
          applyAnchor(el!, scaleRef.current, anchor);
          return;
        }
        pinch.zooming = true;
        pinch.startDist = dist;
        pinch.startScale = scaleRef.current;
      }
      const next = Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, pinch.startScale * (dist / pinch.startDist)));
      if (Math.abs(next - scaleRef.current) < 0.002) {
        // Sin cambio de escala: solo se desplaza con los dedos.
        applyAnchor(el!, scaleRef.current, anchor);
      } else {
        liveScaleRef.current = next;
        setLiveScale(next);
      }
    }

    function onEnd(e: TouchEvent) {
      if (!pinchRef.current || fingers(e).length >= 2) return;
      pinchRef.current = null;
      const final = liveScaleRef.current;
      liveScaleRef.current = null;
      if (final === null) {
        anchorRef.current = null;
        return;
      }
      const committed = clampPageZoom(final);
      // Si el redondeo no cambia la escala, el efecto de zoom no correrá.
      if (committed === final) anchorRef.current = null;
      update({ pageZoom: committed });
      setLiveScale(null);
    }

    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [update]);

  function stepZoom(direction: 1 | -1) {
    const next =
      direction > 0 ? ZOOM_STEPS.find((z) => z > scale + 0.01) : [...ZOOM_STEPS].reverse().find((z) => z < scale - 0.01);
    if (next !== undefined) setScale(next);
  }

  // El texto de los objetos va a notes.content_text (lo guarda NoteEditor).
  const objectsText = useMemo(() => objectsSearchText(doc.objects), [doc.objects]);
  useEffect(() => onObjectsTextChange(objectsText), [objectsText, onObjectsTextChange]);

  // ── Pestañas ────────────────────────────────────────────────
  const objectTab: RibbonTextTab | null = selectedObject
    ? {
        id: OBJECT_TAB,
        label: OBJECT_TAB_LABELS[selectedObject.type],
        icon: OBJECT_TAB_ICONS[selectedObject.type],
        contextual: true,
        content: null,
      }
    : null;
  const allTextTabs = objectTab ? [...textTabs, objectTab] : textTabs;
  // Una pestaña contextual desaparece al salir de su contexto (el cursor deja
  // la tabla, se deselecciona el objeto): entonces se vuelve a la anterior.
  const fallbackTab = returnTab === DRAW_TAB || allTextTabs.some((t) => t.id === returnTab) ? returnTab : (textTabs[0]?.id ?? DRAW_TAB);
  const tab = selectedTab === DRAW_TAB || allTextTabs.some((t) => t.id === selectedTab) ? selectedTab : fallbackTab;
  const activeTextTab = allTextTabs.find((t) => t.id === tab);

  // La pestaña solo elige qué herramientas se ven: no cambia el modo ni quita
  // el foco del editor (el teclado sigue escribiendo).
  const switchTab = useCallback((next: string) => {
    setSelectedTab(next);
    if (next !== OBJECT_TAB) setReturnTab(next);
    if (next !== DRAW_TAB) setSelection(new Set());
    if (next === DRAW_TAB) {
      setPlacing(null);
      setSelectedObjectId(null);
    }
  }, []);

  // ── Modo de entrada ─────────────────────────────────────────
  const changeInputMode = useCallback(
    (next: InputMode) => {
      update({ inputMode: next, inputModeManual: true });
      if (next === 'draw') {
        // En «Solo dibujo» el teclado no actúa sobre la hoja.
        if (document.activeElement instanceof HTMLElement && document.activeElement.closest('.ProseMirror')) {
          document.activeElement.blur();
        }
      }
    },
    [update]
  );

  // Alt+M alterna los tres modos. Se mira `code` además de `key`: con Alt,
  // algunos teclados (macOS, AltGr) cambian la letra que informa `key`.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code !== 'KeyM' && e.key.toLowerCase() !== 'm') return;
      e.preventDefault();
      changeInputMode(nextInputMode(inputMode));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [changeInputMode, inputMode]);

  /** Al seleccionar un objeto se abre su pestaña de formato, como en OneNote. */
  const selectObject = useCallback(
    (id: string | null) => {
      if (selectedObjectId === id) return;
      setSelectedObjectId(id);
      if (id) setSelectedTab(OBJECT_TAB);
      else {
        setSelectedTab((t) => (t === OBJECT_TAB ? returnTab : t));
        setEditingTextId(null);
      }
    },
    [selectedObjectId, returnTab]
  );

  // La selección del lazo solo existe con el lazo activo.
  const activeSelection = settings.tool === 'lasso' ? selection : NO_SELECTION;

  // ── Operaciones sobre objetos ───────────────────────────────
  const { growPage } = ink;
  const updateObject = useCallback(
    (next: CanvasObject) => {
      commit({ ...doc, objects: doc.objects.map((o) => (o.id === next.id ? next : o)) });
      growPage(objectBounds(next));
    },
    [commit, doc, growPage]
  );

  const deleteObject = useCallback(
    (id: string) => {
      commit({ ...doc, objects: doc.objects.filter((o) => o.id !== id) });
      selectObject(null);
      // Si venía del lazo, su caja no debe quedarse apuntando a lo borrado.
      if (selection.has(id)) setSelection(new Set());
    },
    [commit, doc, selectObject, selection]
  );

  const duplicateObject = useCallback(
    (o: CanvasObject) => {
      const copy = translateObject({ ...o, id: newInkId() }, 24, 24);
      commit({ ...doc, objects: [...doc.objects, copy] });
      growPage(objectBounds(copy));
      selectObject(copy.id);
      // Si venía del lazo, su caja pasa a la copia, que es la que se edita.
      if (selection.has(o.id)) setSelection(new Set([copy.id]));
    },
    [commit, doc, growPage, selectObject, selection]
  );

  function arrangeObject(o: CanvasObject, where: 'front' | 'back') {
    const others = doc.objects.filter((x) => x.id !== o.id);
    commit({ ...doc, objects: where === 'front' ? [...others, o] : [o, ...others] });
  }

  function insertObject(o: CanvasObject, openEditor: boolean) {
    commit({ ...doc, objects: [...doc.objects, o] });
    growPage(objectBounds(o));
    selectObject(o.id);
    if (openEditor) setDataEditorId(o.id);
  }

  function center() {
    return pageApi.current?.visibleCenter() ?? { x: TEXT_COLUMN_WIDTH / 2, y: 300 };
  }

  // ── Imágenes flotantes ──────────────────────────────────────
  // La subida es asíncrona: al terminar, el documento se lee por ref (el de
  // este render ya puede ser viejo si mientras tanto se dibujó algo).
  const docRef = useRef(doc);
  const mountedRef = useRef(true);
  useEffect(() => {
    docRef.current = doc;
  });
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /**
   * Pegar (Ctrl+V), soltar o elegir imágenes: cada una entra como objeto
   * flotante de la hoja, centrada en `at` (por defecto, el centro de la
   * vista), y queda seleccionada para moverla o redimensionarla en el acto.
   * Devuelve si entró alguna.
   */
  async function insertImages(sources: ImageSource[], at?: { x: number; y: number }): Promise<boolean> {
    if (sources.length === 0) return false;
    const origin = at ?? center();
    const uploading = sources.some((s) => s.kind === 'file' || s.src.startsWith('data:'));
    const toastId = uploading ? toast.loading(sources.length > 1 ? 'Subiendo imágenes…' : 'Subiendo imagen…') : undefined;
    const resolved = await Promise.all(
      sources.map(async (s) => {
        const r = await resolveImageSource(supabase, userId, s);
        if (!r) return null;
        return { ...r, width: s.kind === 'url' ? s.width : undefined, size: await measureImage(r.src) };
      })
    );
    if (toastId !== undefined) toast.dismiss(toastId);
    if (!mountedRef.current) return false;
    const created = resolved.flatMap((r, i) => {
      if (!r) return [];
      const c = { x: origin.x + i * 24, y: origin.y + i * 24 };
      const o = createImage(r.src, c, r.size, r.alt);
      // Ancho pedido (imagen que deja el texto): mismo tamaño en pantalla.
      if (!r.width || r.width <= 0) return [o];
      const width = Math.round(r.width);
      const height = Math.max(16, Math.round((o.height * width) / o.width));
      return [{ ...o, width, height, x: Math.round(c.x - width / 2), y: Math.round(c.y - height / 2) }];
    });
    const failed = resolved.length - created.length;
    if (failed > 0) {
      toast.error(failed === 1 && resolved.length === 1 ? 'No se pudo subir la imagen. Revisa tu conexión.' : `No se pudieron subir ${failed} imágenes.`);
    }
    if (created.length === 0) return false;
    const current = docRef.current;
    commit({ ...current, objects: [...current.objects, ...created] });
    growPage(unionBoxes(created.map(objectBounds)));
    if (inputModeRef.current !== 'draw') {
      // Lo pegado queda seleccionado, listo para moverlo o redimensionarlo
      // (y Supr, las flechas o Ctrl+D actúan sobre la imagen, no sobre el texto).
      if (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable) document.activeElement.blur();
      setSelectedObjectId(created[created.length - 1].id);
      setSelectedTab(OBJECT_TAB);
    }
    return true;
  }
  const insertImagesRef = useRef(insertImages);
  const inputModeRef = useRef(inputMode);
  useEffect(() => {
    insertImagesRef.current = insertImages;
    inputModeRef.current = inputMode;
    if (imageInsertRef) {
      imageInsertRef.current = (sources, atClient) =>
        insertImagesRef.current(sources, atClient ? pageApi.current?.pointAt(atClient.x, atClient.y) : undefined);
    }
  });
  useEffect(
    () => () => {
      if (imageInsertRef) imageInsertRef.current = null;
    },
    [imageInsertRef]
  );

  // Ctrl+V con imágenes en cualquier punto de la página (con el cursor en el
  // texto, con un objeto seleccionado o en «Solo dibujo»). En captura, antes
  // que Tiptap: si lo pegado trae texto, `imagesFromTransfer` devuelve null y
  // el editor lo pega como siempre.
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (e.defaultPrevented) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      // Campos propios (título, etiquetas, texto de una forma, diálogos).
      if (target?.closest('input, textarea, select, dialog, [role="dialog"]')) return;
      // Otro editor de la pantalla que no es esta página.
      if (target?.isContentEditable && !target.closest('[data-ink-scroll]')) return;
      const sources = imagesFromTransfer(e.clipboardData);
      if (!sources) return;
      e.preventDefault();
      e.stopPropagation();
      void insertImagesRef.current(sources);
    }
    window.addEventListener('paste', onPaste, true);
    return () => window.removeEventListener('paste', onPaste, true);
  }, []);

  // Soltar imágenes (archivos o desde otra web) sobre la hoja: entran donde se sueltan.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const carriesImages = (dt: DataTransfer | null) =>
      !!dt && Array.from(dt.items ?? []).some((i) => i.kind === 'file' && i.type.startsWith('image/'));
    function onDragOver(e: DragEvent) {
      if (!carriesImages(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    }
    function onDrop(e: DragEvent) {
      // Solo archivos: arrastrar una imagen dentro del propio texto es un
      // movimiento de Tiptap y no debe convertirse en una copia flotante.
      if (!Array.from(e.dataTransfer?.files ?? []).some((f) => f.type.startsWith('image/'))) return;
      const sources = imagesFromTransfer(e.dataTransfer);
      if (!sources) return;
      e.preventDefault();
      e.stopPropagation();
      void insertImagesRef.current(sources, pageApi.current?.pointAt(e.clientX, e.clientY));
    }
    el.addEventListener('dragover', onDragOver, true);
    el.addEventListener('drop', onDrop, true);
    return () => {
      el.removeEventListener('dragover', onDragOver, true);
      el.removeEventListener('drop', onDrop, true);
    };
  }, []);

  // ── Selección del lazo ──────────────────────────────────────
  const deleteSelection = useCallback(() => {
    if (selection.size === 0) return;
    commit({ strokes: doc.strokes.filter((s) => !selection.has(s.id)), objects: doc.objects.filter((o) => !selection.has(o.id)) });
    setSelection(new Set());
  }, [commit, doc, selection]);

  function recolorSelection(color: string) {
    commit({
      strokes: doc.strokes.map((s) => (activeSelection.has(s.id) ? { ...s, color } : s)),
      objects: doc.objects.map((o) => (activeSelection.has(o.id) && o.type === 'shape' ? { ...o, data: { ...o.data, stroke: color } } : o)),
    });
  }

  // ── Atajos ──────────────────────────────────────────────────
  // «Lápiz y teclado»: Ctrl+Z / Ctrl+Y deshacen la última capa modificada. Se
  // escucha en captura para adelantarse a Tiptap cuando lo último fue tinta
  // aunque el editor conserve el foco; si fue texto, actúa Tiptap.
  const { canUndo, canRedo } = ink;
  useEffect(() => {
    if (inputMode !== 'auto') return;
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      const isUndo = key === 'z' && !e.shiftKey;
      const isRedo = key === 'y' || (key === 'z' && e.shiftKey);
      if (!isUndo && !isRedo) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, dialog')) return;
      if (lastLayerRef.current !== 'ink') return;
      if (isUndo ? !canUndo : !canRedo) return;
      e.preventDefault();
      e.stopPropagation();
      if (isUndo) undo();
      else redo();
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [inputMode, lastLayerRef, canUndo, canRedo, undo, redo]);

  // Tinta: en «Solo dibujo» o con una selección del lazo. Objetos: con uno
  // seleccionado (el editor de texto no tiene el foco). El resto de atajos de
  // texto los gestiona Tiptap.
  useEffect(() => {
    const inkKeys = inputMode === 'draw' || (inputMode === 'auto' && activeSelection.size > 0);
    const objectActive = inputMode !== 'draw' && selectedObject && !editingTextId;
    if (!inkKeys && !objectActive && !placing) return;
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (e.key === 'Escape') {
        setSelection(new Set());
        setPlacing(null);
        if (selectedObject) selectObject(null);
        return;
      }
      if (!inkKeys && !objectActive) return;
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (inkKeys && (e.key === 'Delete' || e.key === 'Backspace') && activeSelection.size > 0) {
        e.preventDefault();
        deleteSelection();
      } else if (objectActive && selectedObject) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          deleteObject(selectedObject.id);
        } else if (mod && key === 'd') {
          e.preventDefault();
          duplicateObject(selectedObject);
        } else if (e.key.startsWith('Arrow')) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          updateObject(translateObject(selectedObject, dx, dy));
        } else if (e.key === 'Enter' && (selectedObject.type === 'chart' || selectedObject.type === 'cartesian')) {
          e.preventDefault();
          setDataEditorId(selectedObject.id);
        } else if (e.key === 'Enter' && selectedObject.type === 'shape') {
          e.preventDefault();
          setEditingTextId(selectedObject.id);
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inputMode, undo, redo, activeSelection, deleteSelection, selectedObject, editingTextId, placing, deleteObject, duplicateObject, updateObject, selectObject]);

  async function changePaper(patch: { paper_type?: PaperType; paper_spacing?: number }) {
    const parsed = updatePaperSchema.safeParse(patch);
    if (!parsed.success) return void toast.error(parsed.error.issues[0]?.message ?? 'Papel inválido.');
    const previous = { paperType, paperSpacing };
    if (parsed.data.paper_type) setPaperType(parsed.data.paper_type);
    if (parsed.data.paper_spacing) setPaperSpacing(parsed.data.paper_spacing);
    // Cambio de estado sin reglas más allá del CHECK: va directo a Supabase.
    const { error } = await supabase.from('notes').update(parsed.data).eq('id', noteId);
    if (error) {
      setPaperType(previous.paperType);
      setPaperSpacing(previous.paperSpacing);
      toast.error('No se pudo cambiar el papel.');
    }
  }

  // La primera vez que aparece un lápiz, si el usuario nunca eligió el modo a
  // mano, se le cuenta que ya puede dibujar y escribir a la vez.
  const { inputModeManual, penHintShown } = settings;
  const onPenDetected = useCallback(() => {
    if (penHintShown) return;
    update({ penHintShown: true });
    if (!inputModeManual && inputMode === 'auto') {
      toast('Modo lápiz y teclado activo: el lápiz dibuja y el teclado escribe.', { id: 'input-mode-hint' });
    }
  }, [inputMode, inputModeManual, penHintShown, update]);

  // «Recortar al contenido» solo se ofrece si cambiaría algo.
  const content = useMemo(() => contentBounds(doc.strokes, doc.objects), [doc.strokes, doc.objects]);
  const trimmable = canTrim(ink.pageSize, content, ink.textHeight);

  const docked = settings.ribbonDock;
  const drawTab = { id: DRAW_TAB, label: 'Dibujar', icon: <PenLine size={15} />, contextual: false };
  const [first, ...rest] = allTextTabs;
  const tabs = first ? [first, drawTab, ...rest] : [drawTab];

  // Lo elegido en «Insertar › Formas» o en la pestaña «Forma» se recuerda
  // para las formas siguientes.
  const rememberShapeStyle = (style: Partial<ShapeStyle>) => update((s) => ({ shapeStyle: { ...s.shapeStyle, ...style } }));

  let panel: React.ReactNode;
  if (!activeTextTab) {
    panel = (
      <PenToolbar
        settings={settings}
        update={update}
        pickColor={pickColor}
        canUndo={ink.canUndo}
        canRedo={ink.canRedo}
        onUndo={undo}
        onRedo={redo}
        selectionCount={activeSelection.size}
        onRecolorSelection={recolorSelection}
      />
    );
  } else if (activeTextTab.id === OBJECT_TAB && selectedObject) {
    panel = (
      <ObjectToolbar
        object={selectedObject}
        onChange={updateObject}
        onDuplicate={() => duplicateObject(selectedObject)}
        onDelete={() => deleteObject(selectedObject.id)}
        onArrange={(where) => arrangeObject(selectedObject, where)}
        onEditData={() => setDataEditorId(selectedObject.id)}
        onEditText={() => setEditingTextId(selectedObject.id)}
        onStyleUsed={rememberShapeStyle}
      />
    );
  } else if (activeTextTab.id === INSERT_TAB) {
    panel = (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <InsertObjectsGroup
          placing={placing}
          onPlace={(kind) => {
            setPlacing(kind);
            if (kind) selectObject(null);
          }}
          shapeStyle={settings.shapeStyle}
          onShapeStyle={rememberShapeStyle}
          paperColor={settings.paperColor}
          onInsertChart={() => insertObject(createChart(center()), true)}
          onInsertCartesian={(withFunction) => insertObject(createCartesian(center(), withFunction), withFunction)}
        />
        <Divider />
        {activeTextTab.content}
      </div>
    );
  } else {
    panel = activeTextTab.content;
  }

  const ribbon = (
    <div
      className={cn(
        'bg-[var(--color-surface)] border-[var(--color-gray-border)]',
        docked === 'top' ? 'border-b' : 'border-t order-last shadow-[0_-4px_16px_rgba(0,0,0,0.06)]'
      )}
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-1.5">
        <div role="tablist" aria-label="Herramientas de la página" className="flex items-end gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <RibbonTab
              key={t.id}
              id={`ribbon-tab-${t.id}`}
              active={tab === t.id}
              contextual={t.contextual}
              onClick={() => switchTab(t.id)}
              icon={t.icon}
              label={t.label}
            />
          ))}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <PageSizeMenu
            size={ink.pageSize}
            canExpandRight={canExpand(ink.pageSize, 'right')}
            canExpandDown={canExpand(ink.pageSize, 'down')}
            onExpand={ink.expand}
          />
          <PaperMenu
            paperType={paperType}
            paperSpacing={paperSpacing}
            paperColor={settings.paperColor}
            margin={settings.paperMargin}
            onChangePaper={changePaper}
            onChangeColor={(c) => update({ paperColor: c })}
            onChangeMargin={(m) => update({ paperMargin: m })}
            pageSize={ink.pageSize}
            canTrim={trimmable}
            onTrim={ink.trim}
          />
          <button
            type="button"
            onClick={() => update({ ribbonDock: docked === 'top' ? 'bottom' : 'top' })}
            aria-label={docked === 'top' ? 'Fijar la barra abajo' : 'Fijar la barra arriba'}
            title={docked === 'top' ? 'Fijar la barra abajo' : 'Fijar la barra arriba'}
            className="inline-flex items-center justify-center rounded-lg h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11 text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]"
          >
            {docked === 'top' ? <PanelBottom size={17} /> : <PanelTop size={17} />}
          </button>
        </div>
      </div>
      <div role="tabpanel" aria-labelledby={`ribbon-tab-${tab}`} className="px-3 py-2 overflow-x-auto">
        {panel}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {/* Selector de modo de entrada, en la barra superior de NoteEditor. */}
      {modeSlot && createPortal(<InputModeSelector value={inputMode} onChange={changeInputMode} />, modeSlot)}

      {/* Cinta: arriba o abajo (order-last) según el ajuste del usuario. */}
      {ribbon}

      {ink.tooLarge && (
        <div role="status" className="flex items-center gap-2 px-4 py-2 text-sm bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border-b border-[var(--color-gray-border)]">
          <AlertTriangle size={15} className="shrink-0" />
          Esta página tiene más de 2 MB de tinta y puede ir lenta. Te sugerimos continuar en una página nueva.
        </div>
      )}

      {/* Página */}
      {/* min-w-0 en toda la cadena flex: la hoja tiene ancho fijo y, sin él,
          los contenedores crecen con ella en vez de desbordar el scroll. */}
      <div className="relative flex-1 min-h-0 min-w-0 flex flex-col">
      <div
        ref={scrollRef}
        data-ink-scroll
        className="flex-1 min-w-0 w-full overflow-auto overscroll-contain bg-[var(--color-bg)]"
        // Desplazamiento nativo con el dedo en ambos ejes; el pellizco es el
        // propio de la hoja, no el zoom del navegador.
        style={{ touchAction: 'pan-x pan-y' }}
      >
        <NotePage
          ref={pageApi}
          inputMode={inputMode}
          settings={settings}
          onPenDetected={onPenDetected}
          doc={doc}
          commit={commit}
          pageWidth={ink.pageSize.width}
          pageHeight={ink.pageSize.height}
          growPage={growPage}
          onTextHeight={ink.setTextHeight}
          viewportWidth={viewportWidth}
          paperType={paperType}
          paperSpacing={paperSpacing}
          selection={activeSelection}
          onSelectionChange={setSelection}
          selectedObjectId={selectedObject?.id ?? null}
          onSelectObject={selectObject}
          placing={placing}
          onPlaced={() => setPlacing(null)}
          shapeStyle={settings.shapeStyle}
          onEditObject={setDataEditorId}
          editingTextId={editingTextId}
          onEditText={setEditingTextId}
          scale={scale}
          renderScale={committedScale}
          titleBlock={header}
        >
          {children}
        </NotePage>
      </div>
      <ZoomControls
        scale={scale}
        fitted={settings.pageZoom === null}
        onStep={stepZoom}
        onToggleFit={() => setScale(settings.pageZoom === null ? 1 : null)}
      />
      </div>

      {dataEditorObject?.type === 'chart' && (
        <ChartEditorModal
          data={dataEditorObject.data}
          onClose={() => setDataEditorId(null)}
          onSave={(data) => {
            updateObject({ ...dataEditorObject, data });
            setDataEditorId(null);
          }}
        />
      )}
      {dataEditorObject?.type === 'cartesian' && (
        <CartesianEditorModal
          data={dataEditorObject.data}
          onClose={() => setDataEditorId(null)}
          onSave={(data) => {
            updateObject({ ...dataEditorObject, data });
            setDataEditorId(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * Zoom de la hoja, flotando en la esquina inferior derecha: −, porcentaje
 * (alterna entre «ajustar al ancho» y 100 %) y +. Con dos dedos también se
 * hace zoom, en cualquier modo, alrededor del punto medio de los dedos.
 */
function ZoomControls({
  scale,
  fitted,
  onStep,
  onToggleFit,
}: {
  scale: number;
  fitted: boolean;
  onStep: (direction: 1 | -1) => void;
  onToggleFit: () => void;
}) {
  const btn =
    'inline-flex items-center justify-center h-9 pointer-coarse:h-11 rounded-full text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] hover:text-[var(--color-text)] disabled:opacity-40';
  return (
    <div
      role="group"
      aria-label="Zoom de la página"
      className="absolute right-3 bottom-3 z-20 flex items-center gap-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-gray-border)] shadow-[var(--shadow-card)] p-0.5"
    >
      <button type="button" onClick={() => onStep(-1)} disabled={scale <= 0.5} aria-label="Alejar" title="Alejar" className={cn(btn, 'w-9 pointer-coarse:w-11')}>
        <Minus size={16} />
      </button>
      <button
        type="button"
        onClick={onToggleFit}
        title={fitted ? 'Ver al 100 %' : 'Ajustar al ancho'}
        aria-label={`Zoom ${Math.round(scale * 100)} %. ${fitted ? 'Ver al 100 %' : 'Ajustar al ancho'}`}
        className={cn(btn, 'px-2 min-w-14 text-xs font-medium tabular-nums')}
      >
        {fitted ? 'Ajustar' : `${Math.round(scale * 100)} %`}
      </button>
      <button type="button" onClick={() => onStep(1)} disabled={scale >= 3} aria-label="Acercar" title="Acercar" className={cn(btn, 'w-9 pointer-coarse:w-11')}>
        <Plus size={16} />
      </button>
    </div>
  );
}

function RibbonTab({
  id,
  active,
  contextual,
  onClick,
  icon,
  label,
}: {
  id: string;
  active: boolean;
  contextual?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 px-3 h-9 pointer-coarse:h-11 text-sm rounded-t-lg border-b-2 transition-colors shrink-0',
        contextual && 'bg-[color-mix(in_srgb,var(--color-primary)_8%,transparent)]',
        active
          ? 'border-[var(--color-primary)] text-[var(--color-primary)] font-medium'
          : 'border-transparent text-[var(--color-text-soft)] hover:text-[var(--color-text)]'
      )}
    >
      {icon}
      {label}
    </button>
  );
}
