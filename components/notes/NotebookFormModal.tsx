'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Notebook, PaperType } from '@/lib/types';
import { createNotebookSchema } from '@/lib/api/schemas';
import { Modal } from '@/components/shared/Modal';
import { ColorPicker } from '@/components/shared/ColorPicker';
import { createNotebookAction, updateNotebookAction } from '@/app/(app)/notes/actions';
import { SpiralNotebookIcon } from './SpiralNotebookIcon';
import { PaperSwatch } from './PaperSwatch';
import { PAPER_TYPES } from './paper';

interface Props {
  notebook?: Notebook | null;
  onClose: () => void;
  onSaved: (notebook: Notebook) => void;
}

/**
 * Crear o personalizar un cuaderno: nombre, color y papel por defecto.
 * Valida con el mismo esquema que la Server Action. Se monta solo mientras
 * está abierto, así que el estado inicial sale de `notebook`.
 */
export function NotebookFormModal({ notebook, onClose, onSaved }: Props) {
  const editing = !!notebook;
  const [name, setName] = useState(notebook?.name ?? '');
  const [color, setColor] = useState(notebook?.color ?? '#3b82f6');
  const [paper, setPaper] = useState<PaperType>(notebook?.default_paper ?? 'ruled');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = createNotebookSchema.safeParse({ name, color, default_paper: paper });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Revisa los datos.');
      return;
    }
    setError(null);
    setSaving(true);
    const result = editing
      ? await updateNotebookAction(notebook.id, parsed.data)
      : await createNotebookAction(parsed.data);
    setSaving(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(editing ? 'Cuaderno actualizado' : 'Cuaderno creado');
    onSaved(result.data);
  }

  return (
    <Modal open onClose={onClose} title={editing ? 'Personalizar cuaderno' : 'Nuevo cuaderno'} size="md">
      <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5" noValidate>
        <div className="flex items-center gap-4">
          <SpiralNotebookIcon color={color} size={64} />
          <div className="flex-1">
            <label htmlFor="notebook-name" className="block text-sm font-medium text-[var(--color-text)] mb-1">
              Nombre
            </label>
            <input
              id="notebook-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoFocus
              placeholder="Ej. Cálculo II"
              className="w-full px-3 py-2 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
            />
            {error && <p className="mt-1 text-xs text-red-500 dark:text-red-400">{error}</p>}
          </div>
        </div>

        <ColorPicker value={color} onChange={setColor} />

        <fieldset>
          <legend className="block text-sm font-medium text-[var(--color-text)] mb-2">
            Papel por defecto de las páginas nuevas
          </legend>
          <div className="flex flex-wrap gap-2">
            {PAPER_TYPES.map((type) => (
              <PaperSwatch key={type} type={type} size="sm" selected={paper === type} onSelect={() => setPaper(type)} />
            ))}
          </div>
        </fieldset>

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
            {editing ? 'Guardar cambios' : 'Crear cuaderno'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
