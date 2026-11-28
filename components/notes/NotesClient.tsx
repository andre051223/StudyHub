'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  DndContext,
  KeyboardSensor,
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
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FileText, GripVertical, Palette, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Note, NotebookSection, NotebookWithStats } from '@/lib/types';
import { useConfirm } from '@/components/shared/ConfirmProvider';
import { LocalTimestamp } from '@/components/shared/LocalTimestamp';
import { OptionsMenu } from '@/components/shared/OptionsMenu';
import { deleteNotebookAction, reorderNotebooksAction } from '@/app/(app)/notes/actions';
import { cn } from '@/lib/utils';
import { SpiralNotebookIcon } from './SpiralNotebookIcon';
import { NotebookFormModal } from './NotebookFormModal';

type PageSummary = Pick<Note, 'id' | 'title' | 'content_text' | 'tags' | 'section_id' | 'updated_at'>;
type SectionSummary = Pick<NotebookSection, 'id' | 'notebook_id' | 'name' | 'color'>;

interface Props {
  initialNotebooks: NotebookWithStats[];
  sections: SectionSummary[];
  pages: PageSummary[];
}

/**
 * /notes: cuadrícula de cuadernos, más la búsqueda y el filtro por etiquetas
 * sobre todas las páginas, indicando a qué cuaderno y sección pertenece cada
 * resultado. La búsqueda es en memoria sobre lo que ya cargó la página (la
 * paleta Ctrl+K busca en el servidor con full-text).
 */
export function NotesClient({ initialNotebooks, sections, pages }: Props) {
  const confirm = useConfirm();
  const [notebooks, setNotebooks] = useState(initialNotebooks);
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; notebook: NotebookWithStats | null }>({
    open: false,
    notebook: null,
  });

  const sectionById = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const notebookById = useMemo(() => new Map(notebooks.map((n) => [n.id, n])), [notebooks]);
  const allTags = useMemo(() => Array.from(new Set(pages.flatMap((p) => p.tags ?? []))).sort(), [pages]);

  const filtering = search.trim().length > 0 || activeTag !== null;
  const results = useMemo(() => {
    if (!filtering) return [];
    const q = search.trim().toLowerCase();
    return pages.filter((p) => {
      if (activeTag && !p.tags?.includes(activeTag)) return false;
      if (q && !p.title?.toLowerCase().includes(q) && !p.content_text?.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [pages, search, activeTag, filtering]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = notebooks.map((n) => n.id);
    const ordered = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    const previous = notebooks;
    setNotebooks(ordered.map((id, position) => ({ ...notebookById.get(id)!, position })));
    const result = await reorderNotebooksAction({ orderedIds: ordered });
    if (!result.ok) {
      setNotebooks(previous);
      toast.error(result.error);
    }
  }

  async function handleDelete(notebook: NotebookWithStats) {
    const ok = await confirm({
      title: `¿Eliminar «${notebook.name}»?`,
      message: `Se borrarán ${plural(notebook.section_count, 'sección', 'secciones')} y ${plural(
        notebook.page_count,
        'página',
        'páginas'
      )}. Esta acción no se puede deshacer.`,
    });
    if (!ok) return;
    const result = await deleteNotebookAction(notebook.id);
    if (!result.ok) return void toast.error(result.error);
    setNotebooks((prev) => prev.filter((n) => n.id !== notebook.id));
    toast.success('Cuaderno eliminado');
  }

  return (
    <main className="max-w-6xl mx-auto px-4 md:px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="heading-page text-[var(--color-text)]">Notas</h1>
          <p className="text-sm text-[var(--color-text-soft)] mt-1">
            Tus cuadernos, con secciones y páginas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setForm({ open: true, notebook: null })}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display rounded-lg hover:bg-[var(--color-primary-dark)] transition-colors"
        >
          <Plus size={16} />
          Nuevo cuaderno
        </button>
      </header>

      <div className="flex flex-col gap-3 mb-6">
        <div className="relative max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-gray-mid)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar en todas las páginas…"
            aria-label="Buscar en todas las páginas"
            className="w-full pl-9 pr-4 py-2 text-sm rounded-lg bg-[var(--color-surface)] border border-[var(--color-gray-border)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
          />
        </div>
        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por etiqueta">
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                aria-pressed={activeTag === tag}
                className={cn(
                  'text-xs px-2.5 py-1 rounded-full border transition-colors',
                  activeTag === tag
                    ? 'bg-[var(--color-primary)] text-[var(--color-on-primary)] border-[var(--color-primary)]'
                    : 'border-[var(--color-gray-border)] text-[var(--color-text-soft)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]'
                )}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {filtering ? (
        <section aria-live="polite">
          <h2 className="text-eyebrow mb-3">
            {results.length} {results.length === 1 ? 'resultado' : 'resultados'}
          </h2>
          {results.length === 0 ? (
            <p className="text-sm text-[var(--color-text-soft)]">Ninguna página coincide con la búsqueda.</p>
          ) : (
            <ul className="grid gap-3">
              {results.map((page) => {
                const section = sectionById.get(page.section_id);
                const notebook = section ? notebookById.get(section.notebook_id) : undefined;
                return (
                  <li key={page.id}>
                    <Link
                      href={`/notes/${page.id}`}
                      className="block bg-[var(--color-surface)] rounded-xl p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-shadow"
                    >
                      <div className="flex items-center gap-2 text-xs text-[var(--color-text-soft)] mb-1">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: notebook?.color }} aria-hidden />
                        <span className="truncate">
                          {notebook?.name ?? 'Cuaderno'} › {section?.name ?? 'Sección'}
                        </span>
                        <span className="ml-auto shrink-0 text-[var(--color-gray-mid)]">
                          <LocalTimestamp value={page.updated_at} format="date" />
                        </span>
                      </div>
                      <h3 className="font-medium text-[var(--color-text)] truncate">{page.title || 'Sin título'}</h3>
                      {page.content_text && (
                        <p className="text-sm text-[var(--color-text-soft)] mt-1 line-clamp-2">{page.content_text}</p>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : notebooks.length === 0 ? (
        <section className="bg-[var(--color-surface)] rounded-xl p-8 shadow-[var(--shadow-card)] text-center max-w-md mx-auto">
          <FileText size={40} className="mx-auto text-[var(--color-gray-border)] mb-3" />
          <p className="text-[var(--color-text-soft)] mb-4">Todavía no tienes cuadernos.</p>
          <button
            type="button"
            onClick={() => setForm({ open: true, notebook: null })}
            className="text-sm font-medium text-[var(--color-primary)] hover:underline"
          >
            Crear el primer cuaderno
          </button>
        </section>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={notebooks.map((n) => n.id)} strategy={rectSortingStrategy}>
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {notebooks.map((notebook) => (
                <NotebookCard
                  key={notebook.id}
                  notebook={notebook}
                  onEdit={() => setForm({ open: true, notebook })}
                  onDelete={() => handleDelete(notebook)}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      {form.open && (
        <NotebookFormModal
          key={form.notebook?.id ?? 'new'}
          notebook={form.notebook}
          onClose={() => setForm({ open: false, notebook: null })}
          onSaved={(saved) => {
            setNotebooks((prev) => {
              const existing = prev.find((n) => n.id === saved.id);
              return existing
                ? prev.map((n) => (n.id === saved.id ? { ...n, ...saved } : n))
                : [...prev, { ...saved, section_count: 1, page_count: 0, last_edited_at: saved.updated_at }];
            });
            setForm({ open: false, notebook: null });
          }}
        />
      )}
    </main>
  );
}

function NotebookCard({
  notebook,
  onEdit,
  onDelete,
}: {
  notebook: NotebookWithStats;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: notebook.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'group relative bg-[var(--color-surface)] rounded-xl shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-shadow',
        isDragging && 'z-10 shadow-[var(--shadow-card-hover)]'
      )}
    >
      <Link href={`/notes/cuaderno/${notebook.id}`} draggable={false} className="flex flex-col items-center px-4 pt-5 pb-4 rounded-xl">
        <SpiralNotebookIcon color={notebook.color} size={88} className="transition-transform group-hover:-translate-y-0.5" />
        <h2 className="mt-3 font-medium text-[var(--color-text)] text-center line-clamp-2 break-words w-full">
          {notebook.name}
        </h2>
        <p className="text-meta text-center mt-0.5">
          {plural(notebook.section_count, 'sección', 'secciones')} · {plural(notebook.page_count, 'página', 'páginas')}
        </p>
        <p className="text-[11px] text-[var(--color-gray-mid)] text-center mt-0.5">
          Editado el <LocalTimestamp value={notebook.last_edited_at} format="date" />
        </p>
      </Link>

      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={`Mover ${notebook.name}`}
        className="absolute top-2 left-2 w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-gray-mid)] opacity-60 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--color-gray-light)] cursor-grab active:cursor-grabbing touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={15} />
      </button>
      <div className="absolute top-2 right-2">
        <OptionsMenu
          label={`Opciones de ${notebook.name}`}
          buttonClassName="opacity-60 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
          items={[
            { label: 'Renombrar', icon: Pencil, onSelect: onEdit },
            { label: 'Cambiar color', icon: Palette, onSelect: onEdit },
            { label: 'Eliminar', icon: Trash2, onSelect: onDelete, danger: true },
          ]}
        />
      </div>
    </li>
  );
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
