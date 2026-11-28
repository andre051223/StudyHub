'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRightToLine,
  FilePlus,
  FileText,
  Palette,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Note, Notebook, NotebookSection, PaperType } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { useConfirm } from '@/components/shared/ConfirmProvider';
import { LocalTimestamp } from '@/components/shared/LocalTimestamp';
import { OptionsMenu } from '@/components/shared/OptionsMenu';
import { COMPACT_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
import {
  deleteNotebookAction,
  deleteSectionAction,
  reorderSectionsAction,
} from '@/app/(app)/notes/actions';
import { cn } from '@/lib/utils';
import { SpiralNotebookIcon } from './SpiralNotebookIcon';
import { NotebookFormModal } from './NotebookFormModal';
import { SectionFormModal } from './SectionFormModal';
import { PaperPickerModal } from './PaperPickerModal';
import { createPage } from './createPage';
import { PAPER_LABELS } from './paper';

/** Canvas y devicePixelRatio: solo en el navegador. */
const PagePreview = dynamic(() => import('./canvas/PagePreview'), {
  ssr: false,
  loading: () => <div className="flex-1 bg-white" aria-busy />,
});

export type NotebookPage = Pick<
  Note,
  'id' | 'title' | 'content_text' | 'section_id' | 'position' | 'paper_type' | 'paper_spacing' | 'updated_at' | 'created_at'
>;

interface Props {
  notebook: Notebook;
  initialSections: NotebookSection[];
  initialPages: NotebookPage[];
  initialSectionId: string | null;
  userId: string;
}

type SectionForm = { mode: 'create' } | { mode: 'edit'; section: NotebookSection } | null;

/**
 * Un cuaderno: pestañas de secciones arriba (con su color, reordenables) y, a
 * la izquierda, las páginas de la sección activa. En pantallas anchas, al
 * elegir una página se ve su vista previa; en móvil se abre directamente.
 *
 * La sección activa vive en la URL (`?seccion=`), así volver desde el editor
 * devuelve a la misma pestaña.
 */
export function NotebookClient({ notebook: initialNotebook, initialSections, initialPages, initialSectionId, userId }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const supabase = useMemo(() => createClient(), []);
  const compact = useMediaQuery(COMPACT_QUERY);

  const [notebook, setNotebook] = useState(initialNotebook);
  const [sections, setSections] = useState(initialSections);
  const [pages, setPages] = useState(initialPages);
  const [activeId, setActiveId] = useState<string | null>(
    initialSections.some((s) => s.id === initialSectionId) ? initialSectionId : (initialSections[0]?.id ?? null)
  );
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [editingNotebook, setEditingNotebook] = useState(false);
  const [sectionForm, setSectionForm] = useState<SectionForm>(null);
  const [pickingPaper, setPickingPaper] = useState(false);
  const [creating, setCreating] = useState(false);

  const activeSection = sections.find((s) => s.id === activeId) ?? sections[0] ?? null;
  const sectionPages = useMemo(
    () =>
      pages
        .filter((p) => p.section_id === activeSection?.id)
        .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)),
    [pages, activeSection]
  );
  const selectedPage = sectionPages.find((p) => p.id === selectedPageId) ?? sectionPages[0] ?? null;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } })
  );

  function selectSection(id: string) {
    setActiveId(id);
    setSelectedPageId(null);
    router.replace(`/notes/cuaderno/${notebook.id}?seccion=${id}`, { scroll: false });
  }

  // ── Secciones ──────────────────────────────────────────────

  async function saveSectionOrder(ordered: NotebookSection[]) {
    const previous = sections;
    setSections(ordered.map((s, position) => ({ ...s, position })));
    const result = await reorderSectionsAction({ notebook_id: notebook.id, orderedIds: ordered.map((s) => s.id) });
    if (!result.ok) {
      setSections(previous);
      toast.error(result.error);
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = sections.map((s) => s.id);
    void saveSectionOrder(arrayMove(sections, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  }

  function moveSection(section: NotebookSection, delta: -1 | 1) {
    const from = sections.findIndex((s) => s.id === section.id);
    const to = from + delta;
    if (to < 0 || to >= sections.length) return;
    void saveSectionOrder(arrayMove(sections, from, to));
  }

  async function handleDeleteSection(section: NotebookSection) {
    if (sections.length <= 1) {
      toast.error('Un cuaderno necesita al menos una sección.');
      return;
    }
    const count = pages.filter((p) => p.section_id === section.id).length;
    const ok = await confirm({
      title: `¿Eliminar la sección «${section.name}»?`,
      message:
        count > 0
          ? `Se borrarán también sus ${count} ${count === 1 ? 'página' : 'páginas'}. Esta acción no se puede deshacer.`
          : 'Esta acción no se puede deshacer.',
    });
    if (!ok) return;

    const result = await deleteSectionAction(section.id);
    if (!result.ok) return void toast.error(result.error);
    const remaining = sections.filter((s) => s.id !== section.id);
    setSections(remaining);
    setPages((prev) => prev.filter((p) => p.section_id !== section.id));
    if (activeSection?.id === section.id && remaining[0]) selectSection(remaining[0].id);
    toast.success('Sección eliminada');
  }

  // ── Cuaderno ───────────────────────────────────────────────

  async function handleDeleteNotebook() {
    const ok = await confirm({
      title: `¿Eliminar «${notebook.name}»?`,
      message: `Se borrarán ${sections.length} ${sections.length === 1 ? 'sección' : 'secciones'} y ${pages.length} ${
        pages.length === 1 ? 'página' : 'páginas'
      }. Esta acción no se puede deshacer.`,
    });
    if (!ok) return;
    const result = await deleteNotebookAction(notebook.id);
    if (!result.ok) return void toast.error(result.error);
    toast.success('Cuaderno eliminado');
    router.push('/notes');
  }

  // ── Páginas ────────────────────────────────────────────────

  async function handleCreatePage(paper: PaperType) {
    if (!activeSection) return;
    setCreating(true);
    const id = await createPage(supabase, {
      userId,
      sectionId: activeSection.id,
      paper,
      position: sectionPages.length,
    });
    setCreating(false);
    if (!id) {
      toast.error('No se pudo crear la página');
      return;
    }
    setPickingPaper(false);
    router.push(`/notes/${id}`);
  }

  async function handleDeletePage(page: NotebookPage) {
    const ok = await confirm({
      title: '¿Eliminar la página?',
      message: `«${page.title || 'Sin título'}» se eliminará definitivamente.`,
    });
    if (!ok) return;
    const { error } = await supabase.from('notes').delete().eq('id', page.id);
    if (error) return void toast.error('No se pudo eliminar la página');
    setPages((prev) => prev.filter((p) => p.id !== page.id));
    toast.success('Página eliminada');
  }

  return (
    <main className="max-w-6xl mx-auto px-4 md:px-6 py-6">
      {/* Encabezado */}
      <header className="flex flex-wrap items-center gap-3 mb-5">
        <Link
          href="/notes"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-text-soft)] hover:text-[var(--color-text)] rounded-lg px-2 py-1.5 hover:bg-[var(--color-gray-light)]"
        >
          <ArrowLeft size={16} />
          Notas
        </Link>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <SpiralNotebookIcon color={notebook.color} size={34} />
          <h1 className="heading-page text-[var(--color-text)] truncate">{notebook.name}</h1>
          <OptionsMenu
            label={`Opciones de ${notebook.name}`}
            align="left"
            items={[
              { label: 'Personalizar cuaderno', icon: Pencil, onSelect: () => setEditingNotebook(true) },
              { label: 'Eliminar cuaderno', icon: Trash2, onSelect: handleDeleteNotebook, danger: true },
            ]}
          />
        </div>
        <button
          type="button"
          onClick={() => setPickingPaper(true)}
          disabled={!activeSection}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display rounded-lg hover:bg-[var(--color-primary-dark)] disabled:opacity-60 transition-colors"
        >
          <FilePlus size={16} />
          Nueva página
        </button>
      </header>

      {/* Pestañas de secciones */}
      <div className="flex items-end gap-1 border-b border-[var(--color-gray-border)] overflow-x-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={sections.map((s) => s.id)} strategy={horizontalListSortingStrategy}>
            <div role="tablist" aria-label="Secciones" className="flex items-end gap-1">
              {sections.map((section, i) => (
                <SectionTab
                  key={section.id}
                  section={section}
                  active={section.id === activeSection?.id}
                  onSelect={() => selectSection(section.id)}
                  menuItems={[
                    { label: 'Renombrar', icon: Pencil, onSelect: () => setSectionForm({ mode: 'edit', section }) },
                    { label: 'Cambiar color', icon: Palette, onSelect: () => setSectionForm({ mode: 'edit', section }) },
                    ...(i > 0
                      ? [{ label: 'Mover a la izquierda', icon: ArrowLeftToLine, onSelect: () => moveSection(section, -1) }]
                      : []),
                    ...(i < sections.length - 1
                      ? [{ label: 'Mover a la derecha', icon: ArrowRightToLine, onSelect: () => moveSection(section, 1) }]
                      : []),
                    { label: 'Eliminar', icon: Trash2, onSelect: () => handleDeleteSection(section), danger: true },
                  ]}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
        <button
          type="button"
          onClick={() => setSectionForm({ mode: 'create' })}
          aria-label="Nueva sección"
          title="Nueva sección"
          className="mb-1 ml-1 w-9 h-9 shrink-0 rounded-lg flex items-center justify-center text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] hover:text-[var(--color-primary)]"
        >
          <Plus size={18} />
        </button>
      </div>

      {/* Páginas */}
      <div
        role="tabpanel"
        aria-label={activeSection?.name}
        className="mt-4 grid gap-4 md:grid-cols-[300px_1fr]"
      >
        <section className="bg-[var(--color-surface)] rounded-xl shadow-[var(--shadow-card)] overflow-hidden self-start">
          <h2 className="sr-only">Páginas de {activeSection?.name}</h2>
          {sectionPages.length === 0 ? (
            <div className="p-6 text-center">
              <FileText size={32} className="mx-auto text-[var(--color-gray-border)] mb-2" />
              <p className="text-sm text-[var(--color-text-soft)]">Esta sección no tiene páginas.</p>
              <button
                type="button"
                onClick={() => setPickingPaper(true)}
                className="mt-2 text-sm font-medium text-[var(--color-primary)] hover:underline"
              >
                Crear la primera página
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--color-gray-border)]">
              {sectionPages.map((page) => {
                const selected = !compact && page.id === selectedPage?.id;
                return (
                  <li key={page.id} className="group relative">
                    <Link
                      href={`/notes/${page.id}`}
                      onClick={(e) => {
                        // En pantallas anchas, un clic elige la página para la
                        // vista previa; doble clic (o Ctrl/Cmd + clic) la abre.
                        if (compact || e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        setSelectedPageId(page.id);
                      }}
                      onDoubleClick={() => router.push(`/notes/${page.id}`)}
                      aria-current={selected ? 'true' : undefined}
                      className={cn(
                        'block pl-4 pr-12 py-3 transition-colors border-l-[3px]',
                        selected
                          ? 'bg-[var(--color-gray-light)] border-l-[var(--section-color)]'
                          : 'border-l-transparent hover:bg-[var(--color-gray-light)]'
                      )}
                      style={{ ['--section-color' as string]: activeSection?.color }}
                    >
                      <span className="block truncate text-sm font-medium text-[var(--color-text)]">
                        {page.title || 'Sin título'}
                      </span>
                      <span className="block text-[11px] text-[var(--color-gray-mid)] mt-0.5">
                        <LocalTimestamp value={page.updated_at} format="date" />
                      </span>
                    </Link>
                    <div className="absolute right-2 top-1/2 -translate-y-1/2">
                      <OptionsMenu
                        label={`Opciones de ${page.title || 'Sin título'}`}
                        buttonClassName="opacity-60 md:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
                        items={[
                          { label: 'Abrir', icon: FileText, onSelect: () => router.push(`/notes/${page.id}`) },
                          { label: 'Eliminar', icon: Trash2, onSelect: () => handleDeletePage(page), danger: true },
                        ]}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Vista previa (solo en pantallas anchas) */}
        {!compact && selectedPage && (
          <section className="hidden md:flex flex-col bg-[var(--color-surface)] rounded-xl shadow-[var(--shadow-card)] overflow-hidden min-h-[420px]">
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-[var(--color-gray-border)]">
              <div className="min-w-0">
                <h2 className="font-semibold text-[var(--color-text)] truncate">{selectedPage.title || 'Sin título'}</h2>
                <p className="text-meta">
                  {PAPER_LABELS[selectedPage.paper_type]} · Editada el{' '}
                  <LocalTimestamp value={selectedPage.updated_at} format="datetime" />
                </p>
              </div>
              <Link
                href={`/notes/${selectedPage.id}`}
                className="shrink-0 px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display rounded-lg hover:bg-[var(--color-primary-dark)] transition-colors"
              >
                Abrir página
              </Link>
            </div>
            {/* Texto, tinta y formas a escala: la tinta se pide aparte. */}
            <PagePreview
              noteId={selectedPage.id}
              contentText={selectedPage.content_text}
              paperType={selectedPage.paper_type}
              paperSpacing={selectedPage.paper_spacing ?? 32}
            />
          </section>
        )}
      </div>

      {editingNotebook && (
        <NotebookFormModal
          notebook={notebook}
          onClose={() => setEditingNotebook(false)}
          onSaved={(saved) => {
            setNotebook(saved);
            setEditingNotebook(false);
          }}
        />
      )}
      {sectionForm && (
        <SectionFormModal
          key={sectionForm.mode === 'edit' ? sectionForm.section.id : 'new'}
          notebookId={notebook.id}
          defaultColor={notebook.color}
          section={sectionForm.mode === 'edit' ? sectionForm.section : null}
          onClose={() => setSectionForm(null)}
          onSaved={(saved) => {
            setSections((prev) =>
              prev.some((s) => s.id === saved.id) ? prev.map((s) => (s.id === saved.id ? saved : s)) : [...prev, saved]
            );
            if (sectionForm.mode === 'create') selectSection(saved.id);
            setSectionForm(null);
          }}
        />
      )}
      {pickingPaper && (
        <PaperPickerModal
          defaultPaper={notebook.default_paper}
          creating={creating}
          onClose={() => setPickingPaper(false)}
          onConfirm={handleCreatePage}
        />
      )}
    </main>
  );
}

function SectionTab({
  section,
  active,
  onSelect,
  menuItems,
}: {
  section: NotebookSection;
  active: boolean;
  onSelect: () => void;
  menuItems: React.ComponentProps<typeof OptionsMenu>['items'];
}) {
  // Sin KeyboardSensor: en una pestaña, Espacio y Enter deben seleccionarla,
  // no empezar un arrastre. El orden por teclado está en el menú de la pestaña.
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        borderTopColor: section.color,
      }}
      className={cn(
        'group flex items-center rounded-t-lg border border-b-0 border-t-[3px] transition-colors',
        active
          ? 'bg-[var(--color-surface)] border-x-[var(--color-gray-border)] -mb-px pb-px'
          : 'bg-[var(--color-gray-light)] border-x-transparent hover:bg-[var(--color-surface)]',
        isDragging && 'relative z-10 shadow-[var(--shadow-card-hover)]'
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        // Después de `attributes`, que trae role="button": aquí manda el de pestaña.
        role="tab"
        aria-selected={active}
        onClick={onSelect}
        className="flex items-center gap-2 pl-3 pr-1 py-2 text-sm whitespace-nowrap touch-manipulation"
      >
        <span className={cn(active ? 'font-medium text-[var(--color-text)]' : 'text-[var(--color-text-soft)]')}>
          {section.name}
        </span>
      </button>
      <span className="pr-1">
        <OptionsMenu
          label={`Opciones de la sección ${section.name}`}
          align="left"
          buttonClassName={cn(
            'w-7 h-7',
            !active && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100'
          )}
          items={menuItems}
        />
      </span>
    </div>
  );
}
