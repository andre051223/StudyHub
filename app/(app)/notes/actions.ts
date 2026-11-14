'use server';

import { revalidatePath } from 'next/cache';
import { NotebookModel, NotebookSectionModel, NoteModel } from '@/lib/models';
import {
  createNotebookSchema,
  updateNotebookSchema,
  reorderNotebooksSchema,
  createSectionSchema,
  updateSectionSchema,
  reorderSectionsSchema,
  uuid,
} from '@/lib/api/schemas';
import {
  requireUser,
  parseInput,
  actionOk,
  actionErr,
  actionError,
  type ActionResult,
} from '@/lib/api/actions';
import type { Note, Notebook, NotebookSection } from '@/lib/types';

/**
 * Cuadernos y secciones van por Server Action: nombres, colores, la sección
 * con la que nace cada cuaderno y la regla de «al menos una sección» viven en
 * los modelos. Crear y borrar páginas, y su autoguardado, siguen directos a
 * Supabase (alta frecuencia; ver la tabla de §5.5 en markdown/CLAUDE.md).
 */
function revalidateNotes() {
  // 'layout' revalida /notes y todo lo que cuelga de él (cuadernos y páginas).
  revalidatePath('/notes', 'layout');
}

// ─────────────────────────────────────────────────────────────
// Cuadernos
// ─────────────────────────────────────────────────────────────

export async function createNotebookAction(input: unknown): Promise<ActionResult<Notebook>> {
  const parsed = parseInput(createNotebookSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const notebook = await new NotebookModel(supabase).create(parsed.data, userId);
    revalidateNotes();
    return actionOk(notebook);
  } catch (e) {
    return actionError(e, 'No se pudo crear el cuaderno.');
  }
}

export async function updateNotebookAction(id: string, input: unknown): Promise<ActionResult<Notebook>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');
  const parsed = parseInput(updateNotebookSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const notebook = await new NotebookModel(supabase).update(id, parsed.data, userId);
    revalidateNotes();
    return actionOk(notebook);
  } catch (e) {
    return actionError(e, 'No se pudo actualizar el cuaderno.');
  }
}

export async function deleteNotebookAction(id: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');

  try {
    const { supabase, userId } = await requireUser();
    await new NotebookModel(supabase).delete(id, userId);
    revalidateNotes();
    return actionOk(null);
  } catch (e) {
    return actionError(e, 'No se pudo eliminar el cuaderno.');
  }
}

/** Sin revalidar: el cliente ya pintó el orden (igual que tareas y hábitos). */
export async function reorderNotebooksAction(input: unknown): Promise<ActionResult<null>> {
  const parsed = parseInput(reorderNotebooksSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    await new NotebookModel(supabase).reorder(parsed.data.orderedIds, userId);
    return actionOk(null);
  } catch (e) {
    return actionError(e, 'No se pudo guardar el nuevo orden.');
  }
}

// ─────────────────────────────────────────────────────────────
// Secciones
// ─────────────────────────────────────────────────────────────

export async function createSectionAction(input: unknown): Promise<ActionResult<NotebookSection>> {
  const parsed = parseInput(createSectionSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const section = await new NotebookSectionModel(supabase).create(parsed.data, userId);
    revalidateNotes();
    return actionOk(section);
  } catch (e) {
    return actionError(e, 'No se pudo crear la sección.');
  }
}

export async function updateSectionAction(
  id: string,
  input: unknown
): Promise<ActionResult<NotebookSection>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');
  const parsed = parseInput(updateSectionSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const section = await new NotebookSectionModel(supabase).update(id, parsed.data, userId);
    revalidateNotes();
    return actionOk(section);
  } catch (e) {
    return actionError(e, 'No se pudo actualizar la sección.');
  }
}

export async function deleteSectionAction(id: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');

  try {
    const { supabase, userId } = await requireUser();
    await new NotebookSectionModel(supabase).delete(id, userId);
    revalidateNotes();
    return actionOk(null);
  } catch (e) {
    return actionError(e, 'No se pudo eliminar la sección.');
  }
}

export async function reorderSectionsAction(input: unknown): Promise<ActionResult<null>> {
  const parsed = parseInput(reorderSectionsSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    await new NotebookSectionModel(supabase).reorder(
      parsed.data.notebook_id,
      parsed.data.orderedIds,
      userId
    );
    return actionOk(null);
  } catch (e) {
    return actionError(e, 'No se pudo guardar el nuevo orden.');
  }
}

// ─────────────────────────────────────────────────────────────
// Páginas
// ─────────────────────────────────────────────────────────────

/**
 * Mover una página a otra sección. Va por Server Action (no es alta
 * frecuencia y tiene reglas): NoteModel comprueba que la sección sea del
 * usuario y coloca la página al final de la sección de destino.
 */
export async function movePageAction(noteId: string, sectionId: string): Promise<ActionResult<Note>> {
  if (!uuid.safeParse(noteId).success || !uuid.safeParse(sectionId).success) {
    return actionErr('Identificador inválido.');
  }

  try {
    const { supabase, userId } = await requireUser();
    const note = await new NoteModel(supabase).update(noteId, { section_id: sectionId }, userId);
    revalidateNotes();
    return actionOk(note);
  } catch (e) {
    return actionError(e, 'No se pudo mover la página.');
  }
}
