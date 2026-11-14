'use server';

import { revalidatePath } from 'next/cache';
import { HabitModel } from '@/lib/models';
import {
  createHabitSchema,
  updateHabitSchema,
  reorderHabitsSchema,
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
import type { Habit } from '@/lib/types';

const HABITS_PATH = '/desarrollo-personal';

export async function createHabitAction(input: unknown): Promise<ActionResult<Habit>> {
  const parsed = parseInput(createHabitSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const habit = await new HabitModel(supabase).create(parsed.data, userId);
    revalidatePath(HABITS_PATH);
    return actionOk(habit);
  } catch (e) {
    return actionError(e, 'No se pudo crear el hábito.');
  }
}

export async function updateHabitAction(id: string, input: unknown): Promise<ActionResult<Habit>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');

  const parsed = parseInput(updateHabitSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const habit = await new HabitModel(supabase).update(id, parsed.data, userId);
    revalidatePath(HABITS_PATH);
    return actionOk(habit);
  } catch (e) {
    return actionError(e, 'No se pudo actualizar el hábito.');
  }
}

export async function archiveHabitAction(id: string): Promise<ActionResult<Habit>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');

  try {
    const { supabase, userId } = await requireUser();
    const habit = await new HabitModel(supabase).archive(id, userId);
    revalidatePath(HABITS_PATH);
    return actionOk(habit);
  } catch (e) {
    return actionError(e, 'No se pudo archivar el hábito.');
  }
}

export async function restoreHabitAction(id: string): Promise<ActionResult<Habit>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');

  try {
    const { supabase, userId } = await requireUser();
    const habit = await new HabitModel(supabase).restore(id, userId);
    revalidatePath(HABITS_PATH);
    return actionOk(habit);
  } catch (e) {
    return actionError(e, 'No se pudo restaurar el hábito.');
  }
}

export async function deleteHabitAction(id: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');

  try {
    const { supabase, userId } = await requireUser();
    await new HabitModel(supabase).delete(id, userId);
    revalidatePath(HABITS_PATH);
    return actionOk(null);
  } catch (e) {
    return actionError(e, 'No se pudo eliminar el hábito.');
  }
}

/**
 * Sin `revalidatePath`: el cliente ya pintó el orden nuevo de forma optimista,
 * y revalidar solo añadiría latencia al arrastre (igual que en tareas).
 */
export async function reorderHabitsAction(input: unknown): Promise<ActionResult<null>> {
  const parsed = parseInput(reorderHabitsSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    await new HabitModel(supabase).reorder(parsed.data.orderedIds, userId);
    return actionOk(null);
  } catch (e) {
    return actionError(e, 'No se pudo guardar el nuevo orden.');
  }
}
