'use client';

import { useState } from 'react';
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
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Archive, ArchiveRestore, ChevronDown, GripVertical, Pencil, Trash2 } from 'lucide-react';
import type { Habit } from '@/lib/types';
import { cn } from '@/lib/utils';
import { formatHabitValue, scheduleSummary } from './habitIcons';
import { HabitIcon } from './HabitIcon';

interface Props {
  active: Habit[];
  archived: Habit[];
  onEdit: (habit: Habit) => void;
  onArchive: (habit: Habit) => void;
  onRestore: (habit: Habit) => void;
  onDelete: (habit: Habit) => void;
  onReorder: (orderedIds: string[]) => void;
}

/** Gestión de hábitos: orden por arrastre, editar, archivar, restaurar y eliminar. */
export function HabitList({ active, archived, onEdit, onArchive, onRestore, onDelete, onReorder }: Props) {
  const [showArchived, setShowArchived] = useState(false);

  // Igual que el Kanban de tareas: ratón y táctil por separado, con retardo en
  // táctil para que deslizar la página no arrastre una fila sin querer.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active: dragged, over } = event;
    if (!over || dragged.id === over.id) return;
    const ids = active.map((h) => h.id);
    const from = ids.indexOf(String(dragged.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(ids, from, to));
  }

  return (
    <section className="bg-[var(--color-surface)] rounded-xl p-5 shadow-[var(--shadow-card)]">
      <h2 className="heading-section text-[var(--color-text)] mb-1">Mis hábitos</h2>
      <p className="text-meta mb-3">Arrastra para cambiar el orden del tracker.</p>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={active.map((h) => h.id)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1.5">
            {active.map((habit) => (
              <SortableHabitRow
                key={habit.id}
                habit={habit}
                onEdit={() => onEdit(habit)}
                onArchive={() => onArchive(habit)}
                onDelete={() => onDelete(habit)}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      {archived.length > 0 && (
        <div className="mt-4 border-t border-[var(--color-gray-border)] pt-3">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            aria-expanded={showArchived}
            className="flex items-center gap-1.5 text-sm text-[var(--color-text-soft)] hover:text-[var(--color-text)]"
          >
            <ChevronDown size={16} className={cn('transition-transform', showArchived && 'rotate-180')} />
            Archivados ({archived.length})
          </button>
          {showArchived && (
            <ul className="space-y-1.5 mt-2">
              {archived.map((habit) => (
                <li key={habit.id} className="flex items-center gap-3 rounded-lg px-2 py-2 opacity-75">
                  <HabitSummary habit={habit} />
                  <div className="flex items-center gap-1 shrink-0">
                    <IconButton label={`Restaurar ${habit.name}`} onClick={() => onRestore(habit)}>
                      <ArchiveRestore size={16} />
                    </IconButton>
                    <IconButton label={`Eliminar ${habit.name}`} onClick={() => onDelete(habit)} danger>
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function SortableHabitRow({
  habit,
  onEdit,
  onArchive,
  onDelete,
}: {
  habit: Habit;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: habit.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex items-center gap-2 rounded-lg px-1 py-1.5 bg-[var(--color-surface)]',
        isDragging && 'relative z-10 shadow-[var(--shadow-card-hover)]'
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={`Mover ${habit.name}`}
        className="w-8 h-10 flex items-center justify-center text-[var(--color-gray-mid)] cursor-grab active:cursor-grabbing touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} />
      </button>
      <HabitSummary habit={habit} />
      <div className="flex items-center gap-1 shrink-0">
        <IconButton label={`Editar ${habit.name}`} onClick={onEdit}>
          <Pencil size={16} />
        </IconButton>
        <IconButton label={`Archivar ${habit.name}`} onClick={onArchive}>
          <Archive size={16} />
        </IconButton>
        <IconButton label={`Eliminar ${habit.name}`} onClick={onDelete} danger>
          <Trash2 size={16} />
        </IconButton>
      </div>
    </li>
  );
}

function HabitSummary({ habit }: { habit: Habit }) {
  const goal =
    habit.kind === 'quantity'
      ? `Meta: ${formatHabitValue(habit.target_value ?? 0)}${habit.unit ? ` ${habit.unit}` : ''}`
      : 'Sí o no';
  return (
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <span
        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
        style={{ backgroundColor: habit.color }}
        aria-hidden
      >
        <HabitIcon name={habit.icon} size={16} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-[var(--color-text)]">{habit.name}</span>
        <span className="block truncate text-meta">
          {goal} · {scheduleSummary(habit.schedule_days)}
        </span>
      </span>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'w-10 h-10 rounded-lg flex items-center justify-center text-[var(--color-gray-mid)] transition-colors',
        danger
          ? 'hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/15'
          : 'hover:text-[var(--color-text)] hover:bg-[var(--color-gray-light)]'
      )}
    >
      {children}
    </button>
  );
}
