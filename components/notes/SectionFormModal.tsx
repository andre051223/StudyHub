'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { NotebookSection } from '@/lib/types';
import { createSectionSchema, updateSectionSchema } from '@/lib/api/schemas';
import { Modal } from '@/components/shared/Modal';
import { ColorPicker } from '@/components/shared/ColorPicker';
import { createSectionAction, updateSectionAction } from '@/app/(app)/notes/actions';

interface Props {
  notebookId: string;
  /** Color inicial de una sección nueva (el del cuaderno). */
  defaultColor: string;
  section?: NotebookSection | null;
  onClose: () => void;
  onSaved: (section: NotebookSection) => void;
}

/** Crear, renombrar o recolorear una sección. */
export function SectionFormModal({ notebookId, defaultColor, section, onClose, onSaved }: Props) {
  const editing = !!section;
  const [name, setName] = useState(section?.name ?? '');
  const [color, setColor] = useState(section?.color ?? defaultColor);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = editing
      ? updateSectionSchema.safeParse({ name, color })
      : createSectionSchema.safeParse({ notebook_id: notebookId, name, color });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Revisa los datos.');
      return;
    }
    setError(null);
    setSaving(true);
    const result = editing
      ? await updateSectionAction(section.id, parsed.data)
      : await createSectionAction(parsed.data);
    setSaving(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(editing ? 'Sección actualizada' : 'Sección creada');
    onSaved(result.data);
  }

  return (
    <Modal open onClose={onClose} title={editing ? 'Editar sección' : 'Nueva sección'} size="sm">
      <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5" noValidate>
        <div>
          <label htmlFor="section-name" className="block text-sm font-medium text-[var(--color-text)] mb-1">
            Nombre
          </label>
          <input
            id="section-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            autoFocus
            placeholder="Ej. Derivadas"
            className="w-full px-3 py-2 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
          />
          {error && <p className="mt-1 text-xs text-red-500 dark:text-red-400">{error}</p>}
        </div>

        <ColorPicker value={color} onChange={setColor} />

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm text-[var(--color-text-soft)] border border-[var(--color-gray-border)] rounded-lg hover:bg-[var(--color-gray-light)] transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display rounded-lg hover:bg-[var(--color-primary-dark)] disabled:opacity-60 transition-colors flex items-center gap-2"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {editing ? 'Guardar cambios' : 'Crear sección'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
