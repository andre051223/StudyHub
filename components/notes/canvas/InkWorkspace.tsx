'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, PenLine, Type } from 'lucide-react';
import { toast } from 'sonner';
import type { NoteCanvas, PaperType } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { updatePaperSchema } from '@/lib/api/schemas';
import { cn } from '@/lib/utils';
import { NotePage, type EditMode } from './NotePage';
import { PenToolbar } from './PenToolbar';
import { PaperMenu } from './PaperMenu';
import { useInkSettings } from './useInkSettings';
import { useCanvasPersistence, type SaveStatus } from './useCanvasPersistence';

const NO_SELECTION: Set<string> = new Set();

interface Props {
  noteId: string;
  userId: string;
  initialCanvas: NoteCanvas | null;
  initialPaperType: PaperType;
  initialPaperSpacing: number;
  /** Barra de formato de texto (pestaña «Inicio»). */
  textToolbar: React.ReactNode;
  /** Lo que va encima de la página dentro del área desplazable (el título). */
  header: React.ReactNode;
  /** Capa de texto: <EditorContent />. */
  children: React.ReactNode;
  onStatusChange: (status: SaveStatus) => void;
}

/**
 * Área de trabajo de una página: cinta con pestañas «Inicio» (texto) y
 * «Dibujar» (tinta), menú de papel y la página con sus capas.
 *
 * La pestaña elegida es también el modo: en «Inicio» se escribe con teclado y
 * en «Dibujar» se dibuja. Ctrl+Z / Ctrl+Y deshacen la tinta en modo dibujo y
 * el texto (pila propia de Tiptap) en modo texto.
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
  textToolbar,
  header,
  children,
  onStatusChange,
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const { settings, update, pickColor } = useInkSettings();
  const ink = useCanvasPersistence(noteId, userId, initialCanvas);
  const [mode, setMode] = useState<EditMode>('text');
  const [selection, setSelection] = useState<Set<string>>(() => new Set());
  const [paperType, setPaperType] = useState(initialPaperType);
  const [paperSpacing, setPaperSpacing] = useState(initialPaperSpacing);

  const { status, commit, undo, redo, doc } = ink;
  useEffect(() => onStatusChange(status), [status, onStatusChange]);

  const switchMode = useCallback((next: EditMode) => {
    setMode(next);
    if (next === 'text') setSelection(new Set());
    // Sin esto el editor de texto conserva el foco y Ctrl+Z desharía texto.
    if (next === 'draw' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);

  // La selección solo existe con el lazo activo.
  const activeSelection = settings.tool === 'lasso' ? selection : NO_SELECTION;

  const deleteSelection = useCallback(() => {
    if (selection.size === 0) return;
    commit({ ...doc, strokes: doc.strokes.filter((s) => !selection.has(s.id)) });
    setSelection(new Set());
  }, [commit, doc, selection]);

  // Atajos de la tinta (solo en modo dibujo; en modo texto los gestiona Tiptap).
  useEffect(() => {
    if (mode !== 'draw') return;
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && activeSelection.size > 0) {
        e.preventDefault();
        deleteSelection();
      } else if (e.key === 'Escape') {
        setSelection(new Set());
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, undo, redo, activeSelection, deleteSelection]);

  function recolorSelection(color: string) {
    commit({ ...doc, strokes: doc.strokes.map((s) => (activeSelection.has(s.id) ? { ...s, color } : s)) });
  }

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

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Cinta */}
      <div className="border-b border-[var(--color-gray-border)] bg-[var(--color-surface)]">
        <div className="flex items-center justify-between gap-2 px-3 pt-1.5">
          <div role="tablist" aria-label="Herramientas de la página" className="flex items-end gap-1">
            <RibbonTab active={mode === 'text'} onClick={() => switchMode('text')} icon={<Type size={15} />} label="Inicio" />
            <RibbonTab active={mode === 'draw'} onClick={() => switchMode('draw')} icon={<PenLine size={15} />} label="Dibujar" />
          </div>
          <PaperMenu
            paperType={paperType}
            paperSpacing={paperSpacing}
            paperColor={settings.paperColor}
            margin={settings.paperMargin}
            onChangePaper={changePaper}
            onChangeColor={(c) => update({ paperColor: c })}
            onChangeMargin={(m) => update({ paperMargin: m })}
          />
        </div>
        <div role="tabpanel" className="px-3 py-2 overflow-x-auto">
          {mode === 'text' ? (
            textToolbar
          ) : (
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
          )}
        </div>
      </div>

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
          mode={mode}
          onPenInTextMode={() => switchMode('draw')}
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
        >
          {children}
        </NotePage>
      </div>
    </div>
  );
}

function RibbonTab({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 px-3 h-9 pointer-coarse:h-11 text-sm rounded-t-lg border-b-2 transition-colors',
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
