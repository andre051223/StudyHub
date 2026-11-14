'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, Grid3x3, PanelBottom, PanelTop, PenLine, Shapes } from 'lucide-react';
import { toast } from 'sonner';
import type { CanvasObject, NoteCanvas, PaperType, ShapeKind } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { updatePaperSchema } from '@/lib/api/schemas';
import { createCartesian, createChart, objectsSearchText } from '@/lib/canvas/objects';
import { translateObject } from '@/lib/canvas/transform';
import { newInkId } from '@/lib/ink/ids';
import { cn } from '@/lib/utils';
import { Divider } from '../editor/ribbon';
import { NotePage, type EditMode, type NotePageHandle } from './NotePage';
import { PenToolbar } from './PenToolbar';
import { PaperMenu } from './PaperMenu';
import { useInkSettings } from './useInkSettings';
import { useCanvasPersistence, type SaveStatus } from './useCanvasPersistence';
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
  /** Lo que va encima de la página dentro del área desplazable (el título). */
  header: React.ReactNode;
  /** Capa de texto: <EditorContent />. */
  children: React.ReactNode;
  onStatusChange: (status: SaveStatus) => void;
  /** Texto de formas y gráficas, para que la búsqueda los encuentre. */
  onObjectsTextChange: (text: string) => void;
}

/**
 * Área de trabajo de una página: cinta con pestañas «Inicio», «Dibujar»,
 * «Insertar» y las contextuales «Tabla» y «Forma» / «Gráfica», menú de papel
 * y la página con sus capas. La cinta se puede fijar arriba o abajo.
 *
 * La pestaña elegida es también el modo: en «Dibujar» se dibuja y en las
 * demás se escribe con teclado y se manipulan los objetos. Ctrl+Z / Ctrl+Y
 * deshacen la tinta y los objetos en modo dibujo o con un objeto
 * seleccionado, y el texto (pila propia de Tiptap) en el resto.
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
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const { settings, update, pickColor } = useInkSettings();
  const ink = useCanvasPersistence(noteId, userId, initialCanvas);
  const { status, commit, undo, redo, doc } = ink;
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

  const selectedObject = selectedTab !== DRAW_TAB ? (doc.objects.find((o) => o.id === selectedObjectId) ?? null) : null;
  const dataEditorObject = doc.objects.find((o) => o.id === dataEditorId) ?? null;

  useEffect(() => onStatusChange(status), [status, onStatusChange]);

  // El texto de los objetos va a notes.content_text (lo guarda NoteEditor).
  const objectsText = useMemo(() => objectsSearchText(doc.objects), [doc.objects]);
  useEffect(() => onObjectsTextChange(objectsText), [objectsText, onObjectsTextChange]);

  // ── Pestañas ────────────────────────────────────────────────
  const objectTab: RibbonTextTab | null = selectedObject
    ? {
        id: OBJECT_TAB,
        label: selectedObject.type === 'shape' ? 'Forma' : selectedObject.type === 'chart' ? 'Gráfica' : 'Plano',
        icon: selectedObject.type === 'shape' ? <Shapes size={15} /> : selectedObject.type === 'chart' ? <BarChart3 size={15} /> : <Grid3x3 size={15} />,
        contextual: true,
        content: null,
      }
    : null;
  const allTextTabs = objectTab ? [...textTabs, objectTab] : textTabs;
  // Una pestaña contextual desaparece al salir de su contexto (el cursor deja
  // la tabla, se deselecciona el objeto): entonces se vuelve a la anterior.
  const fallbackTab = allTextTabs.some((t) => t.id === returnTab) ? returnTab : (textTabs[0]?.id ?? DRAW_TAB);
  const tab = selectedTab === DRAW_TAB || allTextTabs.some((t) => t.id === selectedTab) ? selectedTab : fallbackTab;
  const mode: EditMode = tab === DRAW_TAB ? 'draw' : 'text';
  const activeTextTab = allTextTabs.find((t) => t.id === tab);

  const switchTab = useCallback((next: string) => {
    setSelectedTab(next);
    if (next !== OBJECT_TAB) setReturnTab(next);
    if (next !== DRAW_TAB) setSelection(new Set());
    if (next === DRAW_TAB) {
      setPlacing(null);
      setSelectedObjectId(null);
      // Sin esto el editor de texto conserva el foco y Ctrl+Z desharía texto.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
  }, []);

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
  const updateObject = useCallback(
    (next: CanvasObject) => commit({ ...doc, objects: doc.objects.map((o) => (o.id === next.id ? next : o)) }),
    [commit, doc]
  );

  const deleteObject = useCallback(
    (id: string) => {
      commit({ ...doc, objects: doc.objects.filter((o) => o.id !== id) });
      selectObject(null);
    },
    [commit, doc, selectObject]
  );

  const duplicateObject = useCallback(
    (o: CanvasObject) => {
      const copy = translateObject({ ...o, id: newInkId() }, 24, 24);
      commit({ ...doc, objects: [...doc.objects, copy] });
      selectObject(copy.id);
    },
    [commit, doc, selectObject]
  );

  function arrangeObject(o: CanvasObject, where: 'front' | 'back') {
    const others = doc.objects.filter((x) => x.id !== o.id);
    commit({ ...doc, objects: where === 'front' ? [...others, o] : [o, ...others] });
  }

  function insertObject(o: CanvasObject, openEditor: boolean) {
    commit({ ...doc, objects: [...doc.objects, o] });
    ink.growPageTo(o.y + o.height + 240);
    selectObject(o.id);
    if (openEditor) setDataEditorId(o.id);
  }

  function center() {
    return pageApi.current?.visibleCenter() ?? { x: 480, y: 300 };
  }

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
  // Tinta: en modo dibujo. Objetos: con uno seleccionado (el editor de texto
  // no tiene el foco). El resto de atajos de texto los gestiona Tiptap.
  useEffect(() => {
    const objectActive = mode === 'text' && selectedObject && !editingTextId;
    if (mode !== 'draw' && !objectActive && !placing) return;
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
      if (mode !== 'draw' && !objectActive) return;
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (mode === 'draw' && (e.key === 'Delete' || e.key === 'Backspace') && activeSelection.size > 0) {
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
        } else if (e.key === 'Enter' && selectedObject.type !== 'shape') {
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
  }, [mode, undo, redo, activeSelection, deleteSelection, selectedObject, editingTextId, placing, deleteObject, duplicateObject, updateObject, selectObject]);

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

  const onPenDetected = useCallback(() => {
    if (settings.penOnly === null) update({ penOnly: true });
  }, [settings.penOnly, update]);

  const docked = settings.ribbonDock;
  const drawTab = { id: DRAW_TAB, label: 'Dibujar', icon: <PenLine size={15} />, contextual: false };
  const [first, ...rest] = allTextTabs;
  const tabs = first ? [first, drawTab, ...rest] : [drawTab];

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
        onStyleUsed={(style) => update((s) => ({ shapeStyle: { ...s.shapeStyle, ...style } }))}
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
          <PaperMenu
            paperType={paperType}
            paperSpacing={paperSpacing}
            paperColor={settings.paperColor}
            margin={settings.paperMargin}
            onChangePaper={changePaper}
            onChangeColor={(c) => update({ paperColor: c })}
            onChangeMargin={(m) => update({ paperMargin: m })}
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
    <div className="flex-1 flex flex-col min-h-0">
      {/* Cinta: arriba o abajo (order-last) según el ajuste del usuario. */}
      {ribbon}

      {ink.tooLarge && (
        <div role="status" className="flex items-center gap-2 px-4 py-2 text-sm bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border-b border-[var(--color-gray-border)]">
          <AlertTriangle size={15} className="shrink-0" />
          Esta página tiene más de 2 MB de tinta y puede ir lenta. Te sugerimos continuar en una página nueva.
        </div>
      )}

      {/* Página */}
      <div data-ink-scroll className="flex-1 overflow-auto bg-[var(--color-bg)]">
        <div className="max-w-[1008px] mx-auto px-2 sm:px-6 pt-6">{header}</div>
        <NotePage
          ref={pageApi}
          mode={mode}
          onPenInTextMode={() => switchTab(DRAW_TAB)}
          settings={settings}
          onPenDetected={onPenDetected}
          doc={doc}
          commit={commit}
          pageHeight={ink.pageHeight}
          growPageTo={ink.growPageTo}
          paperType={paperType}
          paperSpacing={paperSpacing}
          selection={activeSelection}
          onSelectionChange={setSelection}
          selectedObjectId={selectedObject?.id ?? null}
          onSelectObject={selectObject}
          placing={mode === 'text' ? placing : null}
          onPlaced={() => setPlacing(null)}
          shapeStyle={settings.shapeStyle}
          onEditObject={setDataEditorId}
          editingTextId={editingTextId}
          onEditText={setEditingTextId}
        >
          {children}
        </NotePage>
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
        contextual && 'bg-[#67b31f14]',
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
