'use client';

import { useState, useCallback, useRef, useEffect, useMemo, useSyncExternalStore } from 'react';
import NextLink from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEditor, useEditorState, EditorContent, type Editor } from '@tiptap/react';
import {
  ArrowLeft,
  Home,
  PlusSquare,
  Image as ImageIcon,
  Table as TableIcon,
  Trash2,
  Tag,
  X,
  Check,
  ChevronRight,
  FilePlus,
  PanelLeft,
  PanelLeftClose,
  Maximize2,
  Minimize2,
  CloudOff,
  Loader2,
  CircleDot,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useConfirm } from '@/components/shared/ConfirmProvider';
import { toast } from 'sonner';
import type { Note, Notebook, NotebookSection } from '@/lib/types';
import { movePageAction } from '@/app/(app)/notes/actions';
import { LocalTimestamp } from '@/components/shared/LocalTimestamp';
import { createPage } from './createPage';
import type { NoteCanvas } from '@/lib/types';
import type { SaveStatus } from './canvas/useCanvasPersistence';
import { useAutosave } from '@/hooks/useAutosave';
import { snapshotOf } from '@/lib/autosave';
import type { RibbonTextTab } from './canvas/InkWorkspace';
import type { InsertImages } from './canvas/images';
import { NodeSelection } from '@tiptap/pm/state';
import { buildEditorExtensions } from './editor/extensions';
import { objectsSearchText } from '@/lib/canvas/objects';
import { normalizeObjects } from '@/lib/ink/serialize';
import { HomeToolbar } from './editor/HomeToolbar';
import { InlineImageToolbar, InsertToolbar, TableToolbar } from './editor/InsertToolbar';

/**
 * La tinta (canvas, Pointer Events, localStorage) solo existe en el
 * navegador: se carga aparte y sin render de servidor.
 */
const InkWorkspace = dynamic(() => import('./canvas/InkWorkspace'), {
  ssr: false,
  loading: () => <div className="flex-1 bg-[var(--color-bg)]" aria-busy />,
});

export interface SiblingPage {
  id: string;
  title: string;
  updated_at: string;
}

export interface MoveTarget {
  id: string;
  name: string;
  notebookId: string;
  notebookName: string;
}

interface Props {
  note: Note;
  notebook: Pick<Notebook, 'id' | 'name' | 'color' | 'default_paper'>;
  section: Pick<NotebookSection, 'id' | 'name' | 'color'>;
  /** Páginas de la misma sección, para el panel lateral. */
  siblings: SiblingPage[];
  /** Secciones a las que se puede mover la página, con su cuaderno. */
  moveTargets: MoveTarget[];
  userId: string;
  /** Tinta y objetos de la página; null si aún no se ha dibujado nada. */
  initialCanvas: NoteCanvas | null;
}

const STATUS_LABELS: Record<SaveStatus, string> = {
  saved: 'Guardado',
  saving: 'Guardando…',
  unsaved: 'Sin guardar',
  offline: 'Sin conexión · se guardará al reconectar',
};

const PANEL_KEY = 'studyhub_notes_panel';

/**
 * Preferencia del panel lateral (abierto o cerrado), recordada en
 * localStorage. Va en un almacén externo con useSyncExternalStore: en el
 * servidor no hay localStorage, así que el snapshot de servidor es «abierto»
 * y el cliente corrige tras hidratar. localStorage puede fallar (ventana
 * privada, almacenamiento bloqueado): entonces la preferencia vive en memoria.
 */
const panelListeners = new Set<() => void>();
let panelMemory: boolean | null = null;

function readPanelOpen(): boolean {
  if (panelMemory !== null) return panelMemory;
  try {
    return window.localStorage.getItem(PANEL_KEY) !== 'closed';
  } catch {
    return true;
  }
}

function writePanelOpen(open: boolean) {
  panelMemory = open;
  try {
    window.localStorage.setItem(PANEL_KEY, open ? 'open' : 'closed');
  } catch {
    // Sin almacenamiento local la preferencia solo dura esta visita.
  }
  for (const listener of panelListeners) listener();
}

function subscribePanel(listener: () => void) {
  panelListeners.add(listener);
  return () => panelListeners.delete(listener);
}

export function NoteEditor({ note, notebook, section, siblings, moveTargets, userId, initialCanvas }: Props) {
  // Memorizado: un cliente nuevo en cada render cambiaba la identidad de las
  // funciones de guardado y volvía a disparar efectos.
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const confirm = useConfirm();
  const [title, setTitle] = useState(note.title);
  const panelOpen = useSyncExternalStore(subscribePanel, readPanelOpen, () => true);
  const [mobilePanel, setMobilePanel] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [moving, setMoving] = useState(false);
  const [creatingPage, setCreatingPage] = useState(false);
  const [tags, setTags] = useState<string[]>(note.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [inkStatus, setInkStatus] = useState<SaveStatus>('saved');
  /** Hueco de la barra superior donde InkWorkspace pinta el selector de modo. */
  const [modeSlot, setModeSlot] = useState<HTMLDivElement | null>(null);
  const sectionHref = `/notes/cuaderno/${notebook.id}?seccion=${section.id}`;

  // El autoguardado lee los campos por ref, nunca de un closure congelado: un
  // setTimeout que cerraba sobre el título inicial lo revertía un segundo
  // después de cambiarlo. Los manejadores actualizan el ref en el acto (para
  // `flush()` inmediato) y el efecto lo mantiene al día en cada render.
  const fieldsRef = useRef({ title, tags });
  useEffect(() => {
    fieldsRef.current = { title, tags };
  }, [title, tags]);

  // Texto de los objetos de la página (formas, gráficas). Arranca con el de lo
  // guardado, así abrir la página no provoca un guardado de más.
  const objectsTextRef = useRef<string>(objectsSearchText(normalizeObjects(initialCanvas?.objects)));

  // `onUpdate` se define en el primer render, cuando useEditor todavía puede
  // devolver null, así que el editor también se lee por ref.
  const editorRef = useRef<Editor | null>(null);

  /** Última capa modificada, para que Ctrl+Z deshaga lo último hecho (texto o tinta). */
  const lastLayerRef = useRef<'ink' | 'text' | null>(null);

  /** Inserta imágenes flotantes en la hoja; la registra InkWorkspace al montar. */
  const imageInsertRef = useRef<InsertImages | null>(null);

  /** Lo que se guarda en `notes`, leído en el momento de guardar. */
  const readFields = useCallback(() => {
    const e = editorRef.current;
    if (!e) return null;
    const objectsText = objectsTextRef.current;
    const text = e.getText();
    return {
      ...fieldsRef.current,
      content: e.getJSON(),
      // El texto de formas y gráficas se añade para que la búsqueda los encuentre.
      content_text: objectsText ? `${text}\n${objectsText}` : text,
    };
  }, []);

  const { status: saveStatus, markDirty, flush, resetBaseline } = useAutosave({
    getSnapshot: () => snapshotOf(readFields() ?? {}),
    save: async () => {
      const fields = readFields();
      if (!fields) return true;
      const { error } = await supabase.from('notes').update(fields).eq('id', note.id);
      return !error;
    },
    delayMs: 1000,
    errorToastId: 'note-save-error',
    errorMessage: 'No se pudo guardar la página. Revisa tu conexión.',
  });

  const extensions = useMemo(() => buildEditorExtensions(), []);
  const editor = useEditor({
    // Next.js renderiza este componente también en el servidor, donde no hay
    // DOM: el editor se crea tras montar, sin desajuste de hidratación. Sin
    // indicarlo, Tiptap 3 lanza un error en desarrollo (en producción solo
    // devolvía null). Mientras tanto `editor` es null y se pinta el hueco.
    immediatelyRender: false,
    extensions,
    content: Object.keys(note.content ?? {}).length > 0 ? note.content : undefined,
    onCreate: ({ editor: created }) => {
      // La nota tal como llegó del servidor (ya normalizada por Tiptap) es la
      // «última guardada»: abrir una página no provoca ningún guardado.
      editorRef.current = created;
      resetBaseline();
    },
    onUpdate: () => {
      lastLayerRef.current = 'text';
      markDirty();
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // La pestaña contextual «Tabla» aparece con el cursor dentro de una tabla.
  const inTable = useEditorState({ editor, selector: ({ editor: e }) => e?.isActive('table') ?? false }) ?? false;
  // Y «Imagen», con una imagen del texto seleccionada.
  const inlineImageSelected =
    useEditorState({
      editor,
      selector: ({ editor: e }) => {
        const s = e?.state.selection;
        return s instanceof NodeSelection && s.node.type.name === 'image';
      },
    }) ?? false;

  const handleObjectsText = useCallback(
    (text: string) => {
      if (text === objectsTextRef.current) return;
      objectsTextRef.current = text;
      markDirty();
    },
    [markDirty]
  );

  /**
   * «Insertar › Imagen»: las imágenes entran como objetos flotantes de la hoja
   * (se mueven y se redimensionan). Las sube InkWorkspace.
   */
  function handleImageInsert() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;
    input.onchange = () => {
      const files = Array.from(input.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) return;
      void imageInsertRef.current?.(files.map((file) => ({ kind: 'file', file, name: file.name })));
    };
    input.click();
  }

  /**
   * Imagen dentro del texto (páginas de antes) → objeto flotante en el mismo
   * sitio y con el mismo ancho. Solo se quita del texto si entró en la hoja.
   */
  async function floatSelectedImage() {
    const e = editorRef.current;
    const insert = imageInsertRef.current;
    if (!e || !insert) return;
    const { selection } = e.state;
    if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') return;
    const pos = selection.from;
    const node = selection.node;
    const dom = e.view.nodeDOM(pos);
    const img = dom instanceof HTMLImageElement ? dom : dom instanceof HTMLElement ? dom.querySelector('img') : null;
    const rect = img?.getBoundingClientRect();
    const ok = await insert(
      // offsetWidth está en unidades lógicas: la hoja se escala con transform.
      [{ kind: 'url', src: String(node.attrs.src ?? ''), alt: String(node.attrs.alt ?? ''), width: img?.offsetWidth || undefined }],
      rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined
    );
    if (!ok) return;
    // La posición puede haber cambiado mientras se subía (imagen incrustada).
    let at = e.state.doc.nodeAt(pos) === node ? pos : -1;
    if (at < 0) {
      e.state.doc.descendants((n, p) => {
        if (at >= 0) return false;
        if (n === node) at = p;
        return true;
      });
    }
    if (at >= 0) e.chain().deleteRange({ from: at, to: at + node.nodeSize }).run();
  }

  async function handleDelete() {
    // Mismo diálogo que en el resto de la aplicación; antes esta pantalla
    // tenía su propia confirmación en línea de dos pasos.
    const ok = await confirm({
      title: '¿Eliminar la página?',
      message: `«${title || 'Sin título'}» se eliminará definitivamente.`,
    });
    if (!ok) return;

    const { error } = await supabase.from('notes').delete().eq('id', note.id);
    if (error) {
      toast.error('No se pudo eliminar la página');
      return;
    }
    toast.success('Página eliminada');
    router.push(sectionHref);
  }

  function togglePanel() {
    writePanelOpen(!panelOpen);
  }

  async function handleMove(targetId: string) {
    if (!targetId || targetId === section.id) return;
    // Lo pendiente se guarda antes de mover, para no perder lo último escrito.
    await flush();
    setMoving(true);
    const result = await movePageAction(note.id, targetId);
    setMoving(false);
    if (!result.ok) return void toast.error(result.error);
    const target = moveTargets.find((t) => t.id === targetId);
    toast.success(target ? `Página movida a ${target.notebookName} › ${target.name}` : 'Página movida');
    router.refresh();
  }

  async function handleNewPage() {
    setCreatingPage(true);
    const id = await createPage(supabase, {
      userId,
      sectionId: section.id,
      paper: notebook.default_paper,
      position: siblings.length,
    });
    setCreatingPage(false);
    if (!id) return void toast.error('No se pudo crear la página');
    router.push(`/notes/${id}`);
  }

  function addTag(tag: string) {
    const t = tag.trim().toLowerCase();
    if (t && !tags.includes(t)) {
      const next = [...tags, t];
      setTags(next);
      fieldsRef.current = { ...fieldsRef.current, tags: next };
      markDirty();
    }
    setTagInput('');
  }

  function removeTag(tag: string) {
    const next = tags.filter((t) => t !== tag);
    setTags(next);
    fieldsRef.current = { ...fieldsRef.current, tags: next };
    markDirty();
  }

  if (!editor) return null;

  const pagesPanel = (
    <nav aria-label={`Páginas de ${section.name}`} className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--color-gray-border)]">
        <span className="text-eyebrow truncate">{section.name}</span>
        <button
          type="button"
          onClick={handleNewPage}
          disabled={creatingPage}
          aria-label="Nueva página en esta sección"
          title="Nueva página"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] hover:text-[var(--color-primary)] disabled:opacity-50"
        >
          <FilePlus size={15} />
        </button>
      </div>
      <ul className="flex-1 overflow-y-auto py-1">
        {siblings.map((page) => {
          const current = page.id === note.id;
          return (
            <li key={page.id}>
              <NextLink
                href={`/notes/${page.id}`}
                aria-current={current ? 'page' : undefined}
                onClick={() => setMobilePanel(false)}
                className={`block px-4 py-2 border-l-[3px] transition-colors ${
                  current
                    ? 'bg-[var(--color-gray-light)] font-medium text-[var(--color-text)]'
                    : 'border-l-transparent text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
                }`}
                style={current ? { borderLeftColor: section.color } : undefined}
              >
                <span className="block truncate text-sm">{(current ? title : page.title) || 'Sin título'}</span>
                <span className="block text-[11px] text-[var(--color-gray-mid)]">
                  <LocalTimestamp value={page.updated_at} format="date" />
                </span>
              </NextLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  // Texto y tinta se guardan por separado; el indicador muestra el peor de los
  // dos, con prioridad offline > unsaved > saving > saved.
  const either = (s: SaveStatus) => saveStatus === s || inkStatus === s;
  const shownStatus: SaveStatus = either('offline')
    ? 'offline'
    : either('unsaved')
      ? 'unsaved'
      : either('saving')
        ? 'saving'
        : 'saved';

  // Cinta al estilo de OneNote: «Inicio» (formato), «Dibujar» (la añade
  // InkWorkspace), «Insertar» y, con el cursor en una tabla, «Tabla».
  const textTabs: RibbonTextTab[] = [
    { id: 'home', label: 'Inicio', icon: <Home size={15} />, content: <HomeToolbar editor={editor} /> },
    {
      id: 'insert',
      label: 'Insertar',
      icon: <PlusSquare size={15} />,
      content: <InsertToolbar editor={editor} onInsertImage={handleImageInsert} />,
    },
    ...(inTable
      ? [{ id: 'table', label: 'Tabla', icon: <TableIcon size={15} />, content: <TableToolbar editor={editor} />, contextual: true }]
      : []),
    ...(inlineImageSelected && editor
      ? [{ id: 'inline-image', label: 'Imagen', icon: <ImageIcon size={15} />, content: <InlineImageToolbar editor={editor} onFloat={() => void floatSelectedImage()} />, contextual: true }]
      : []),
  ];

  return (
    <div
      className={
        // Modo enfoque: la página tapa la barra de navegación y se ocultan
        // las etiquetas, para ganar alto en tablet horizontal o con la
        // pantalla dividida. dvh y no vh: en tablet vh incluye la barra del
        // navegador y cortaba la parte de abajo.
        focusMode
          ? 'fixed inset-0 z-[45] flex flex-col h-dvh bg-[var(--color-surface)]'
          : 'flex flex-col min-w-0 h-[calc(100dvh-var(--app-topbar-h))] bg-[var(--color-surface)]'
      }
    >
      {/* Top bar */}
      {/* En tablet vertical (< 1024 px) se ocultan las migas de pan y los
          textos del estado y del modo quedan en iconos: antes los botones de
          la derecha se amontonaban. Todos los botones miden 44 px al tacto. */}
      <div className={`flex items-center gap-1.5 sm:gap-2 lg:gap-3 px-2 sm:px-4 lg:px-6 border-b border-[var(--color-gray-border)] min-w-0 ${focusMode ? 'py-1.5' : 'py-2 lg:py-3'}`}>
        <button
          onClick={() => router.push(sectionHref)}
          className="shrink-0 inline-flex items-center justify-center p-2 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg hover:bg-[var(--color-gray-light)] text-[var(--color-text-soft)] transition-colors"
          aria-label={`Volver a ${notebook.name}`}
        >
          <ArrowLeft size={18} />
        </button>

        <button
          type="button"
          onClick={() =>
            window.matchMedia('(min-width: 1024px)').matches ? togglePanel() : setMobilePanel((v) => !v)
          }
          aria-label="Mostrar u ocultar las páginas de la sección"
          title="Páginas de la sección"
          className="shrink-0 inline-flex items-center justify-center p-2 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg hover:bg-[var(--color-gray-light)] text-[var(--color-text-soft)] transition-colors"
        >
          <span className="hidden lg:inline">{panelOpen ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}</span>
          <span className="lg:hidden"><PanelLeft size={18} /></span>
        </button>

        {/* Migas de pan: Cuaderno › Sección › Página */}
        <nav aria-label="Ruta" className="min-w-0 hidden lg:block">
          <ol className="flex items-center gap-1 text-sm min-w-0">
            <li className="flex items-center gap-1.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: notebook.color }} aria-hidden />
              <NextLink
                href={`/notes/cuaderno/${notebook.id}`}
                className="truncate max-w-40 text-[var(--color-text-soft)] hover:text-[var(--color-text)] hover:underline"
              >
                {notebook.name}
              </NextLink>
            </li>
            <li aria-hidden>
              <ChevronRight size={14} className="text-[var(--color-gray-mid)]" />
            </li>
            <li className="min-w-0">
              <NextLink
                href={sectionHref}
                className="block truncate max-w-40 text-[var(--color-text-soft)] hover:text-[var(--color-text)] hover:underline"
              >
                {section.name}
              </NextLink>
            </li>
            <li aria-hidden>
              <ChevronRight size={14} className="text-[var(--color-gray-mid)]" />
            </li>
            <li className="min-w-0">
              <span aria-current="page" className="block truncate max-w-48 font-medium text-[var(--color-text)]">
                {title || 'Sin título'}
              </span>
            </li>
          </ol>
        </nav>

        <label className="sr-only" htmlFor="move-page">
          Mover a otra sección
        </label>
        <select
          id="move-page"
          value=""
          disabled={moving}
          onChange={(e) => handleMove(e.target.value)}
          className="min-w-0 shrink text-sm border border-[var(--color-gray-border)] bg-[var(--color-surface)] rounded-lg px-2 py-1.5 pointer-coarse:h-11 text-[var(--color-text-soft)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] w-28 lg:w-auto lg:max-w-36"
        >
          <option value="">Mover a…</option>
          {Array.from(new Map(moveTargets.map((t) => [t.notebookId, t.notebookName]))).map(([nbId, nbName]) => (
            <optgroup key={nbId} label={nbName}>
              {moveTargets
                .filter((t) => t.notebookId === nbId && t.id !== section.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>

        {/* Estado de guardado. «Guardado» ya no se pinta con el verde de
            marca: ese color es el de las acciones, y aquí no hay nada que
            pulsar. Un estado en reposo se comunica bajando el tono. */}
        {/* Selector «Lápiz y teclado / Solo dibujo / Solo texto» (lo pinta
            InkWorkspace, que es quien tiene los ajustes de la tinta). */}
        <div ref={setModeSlot} className="ml-auto flex items-center shrink-0" />

        <span
          className={`shrink-0 text-xs flex items-center gap-1.5 ${
            shownStatus === 'unsaved' || shownStatus === 'offline'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-[var(--color-gray-mid)]'
          }`}
          role="status"
          aria-live="polite"
          title={STATUS_LABELS[shownStatus]}
        >
          {shownStatus === 'saved' && <Check size={14} aria-hidden />}
          {shownStatus === 'saving' && <Loader2 size={14} className="animate-spin" aria-hidden />}
          {shownStatus === 'unsaved' && <CircleDot size={14} aria-hidden />}
          {shownStatus === 'offline' && <CloudOff size={14} aria-hidden />}
          {/* El texto solo cabe con pantalla ancha; en tablet queda el icono
              (y el texto sigue disponible para lectores de pantalla). */}
          <span className="sr-only xl:not-sr-only">{STATUS_LABELS[shownStatus]}</span>
        </span>

        <button
          onClick={handleDelete}
          className="shrink-0 inline-flex items-center justify-center p-2 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/15 text-[var(--color-gray-mid)] hover:text-red-500 transition-colors"
          aria-label="Eliminar página"
        >
          <Trash2 size={16} />
        </button>

        <button
          type="button"
          onClick={() => setFocusMode((v) => !v)}
          aria-pressed={focusMode}
          aria-label={focusMode ? 'Salir del modo enfoque' : 'Ampliar el área de trabajo'}
          title={focusMode ? 'Salir del modo enfoque' : 'Ampliar el área de trabajo'}
          className="shrink-0 inline-flex items-center justify-center p-2 pointer-coarse:w-11 pointer-coarse:h-11 rounded-lg hover:bg-[var(--color-gray-light)] text-[var(--color-text-soft)] transition-colors"
        >
          {focusMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>

      {/* Tags bar */}
      <div className={`items-center gap-2 px-3 sm:px-6 py-2 border-b border-[var(--color-gray-border)] flex-wrap ${focusMode ? 'hidden' : 'flex'}`}>
        <Tag size={13} className="text-[var(--color-gray-mid)] flex-shrink-0" />
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
          >
            #{tag}
            <button onClick={() => removeTag(tag)} className="hover:text-red-500 transition-colors">
              <X size={10} />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addTag(tagInput);
            }
          }}
          placeholder="Añadir tag..."
          className="text-xs border-none outline-none bg-transparent text-[var(--color-text-soft)] placeholder:text-[var(--color-gray-mid)] min-w-24"
        />
      </div>

      {/* min-w-0: sin él, InkWorkspace (hijo flex en fila) nunca es más
          angosto que la hoja y se ensancha con el zoom, así que su scroll
          nunca se desborda en horizontal. */}
      <div className="flex-1 flex min-h-0 min-w-0 relative overflow-hidden">
        {panelOpen && (
          <aside className="hidden lg:block w-60 shrink-0 border-r border-[var(--color-gray-border)] bg-[var(--color-surface)]">
            {pagesPanel}
          </aside>
        )}
        {mobilePanel && (
          <>
            <button
              type="button"
              aria-label="Cerrar el panel de páginas"
              className="lg:hidden absolute inset-0 z-20 bg-black/30"
              onClick={() => setMobilePanel(false)}
            />
            <aside className="lg:hidden absolute left-0 top-0 bottom-0 z-30 w-72 max-w-[85%] bg-[var(--color-surface)] border-r border-[var(--color-gray-border)] shadow-[var(--shadow-card-hover)]">
              {pagesPanel}
            </aside>
          </>
        )}
        <InkWorkspace
          noteId={note.id}
          userId={userId}
          initialCanvas={initialCanvas}
          initialPaperType={note.paper_type}
          initialPaperSpacing={note.paper_spacing}
          textTabs={textTabs}
          onStatusChange={setInkStatus}
          onObjectsTextChange={handleObjectsText}
          lastLayerRef={lastLayerRef}
          modeSlot={modeSlot}
          imageInsertRef={imageInsertRef}
          header={
            // Como en OneNote: el título escrito en la esquina superior
            // izquierda del papel, subrayado, con la fecha y la hora de
            // creación debajo. Hereda el color de tinta del papel.
            <div className="max-w-[560px]">
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  fieldsRef.current = { ...fieldsRef.current, title: e.target.value };
                  markDirty();
                }}
                onBlur={() => void flush()}
                placeholder="Título de la página"
                aria-label="Título de la página"
                className="w-full text-[28px] leading-tight font-semibold bg-transparent text-inherit border-0 border-b border-current/25 focus:border-[var(--color-primary)] outline-none pb-1 placeholder:text-current placeholder:opacity-35"
              />
              <p className="mt-1.5 flex gap-4 text-[13px] opacity-60">
                <LocalTimestamp value={note.created_at} format="date" />
                <LocalTimestamp value={note.created_at} format="time" />
              </p>
            </div>
          }
        >
          <EditorContent editor={editor} />
        </InkWorkspace>
      </div>
    </div>
  );
}
