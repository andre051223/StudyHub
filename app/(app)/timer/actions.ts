'use server';

import { revalidatePath } from 'next/cache';
import { SessionModel } from '@/lib/models';
import {
  uuid,
  createSessionSchema,
  updateSessionSchema,
  updateGoalsSchema,
} from '@/lib/api/schemas';
import {
  requireUser,
  parseInput,
  actionOk,
  actionErr,
  actionError,
  type ActionResult,
} from '@/lib/api/actions';
import type { StudySession } from '@/lib/types';

/**
 * Guardado de sesiones de estudio y metas.
 *
 * Pasa por Server Action porque `SessionModel.create` tiene reglas reales: el
 * rango 10–45 solo aplica a «Trabajo profundo» y no al cronómetro, el modo
 * Pomodoro (retirado) ya no admite sesiones nuevas y el tiempo transcurrido no
 * puede ser negativo. Editar una sesión antigua conserva su rango histórico
 * (ver `PLANNED_RANGE` en lib/models/SessionModel.ts).
 */

export async function createSessionAction(
  input: unknown
): Promise<ActionResult<StudySession>> {
  const parsed = parseInput(createSessionSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const session = await new SessionModel(supabase).create(parsed.data, userId);
    // Sin revalidatePath a propósito: obligaba a re-renderizar en el servidor
    // la página actual y devolverla en esta misma respuesta, y eso hacía que
    // "Detener" tardara segundos. El reloj ya inserta la sesión en las listas
    // de /timer (TimerProvider.onSessionSaved), y /timer y /dashboard son
    // dinámicas: se vuelven a pedir al navegar a ellas.
    return actionOk(session);
  } catch (e) {
    return actionError(e, 'No se pudo guardar la sesión.');
  }
}

/**
 * Corrige una sesión guardada, o solo la califica.
 *
 * Las dos cosas pasan por aquí porque son la misma escritura: responder «¿cómo
 * fue?» al terminar es un update de un solo campo sobre la fila recién creada.
 */
export async function updateSessionAction(
  id: unknown,
  input: unknown
): Promise<ActionResult<StudySession>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');

  const parsed = parseInput(updateSessionSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const session = await new SessionModel(supabase).update(
      id as string,
      parsed.data,
      userId
    );
    revalidatePath('/timer');
    revalidatePath('/dashboard');
    // El tiempo acumulado por tarea se calcula sobre estas filas.
    revalidatePath('/tasks');
    return actionOk(session);
  } catch (e) {
    return actionError(e, 'No se pudo actualizar la sesión.');
  }
}

export async function deleteSessionAction(id: unknown): Promise<ActionResult<{ id: string }>> {
  if (!uuid.safeParse(id).success) return actionErr('Identificador inválido.');

  try {
    const { supabase, userId } = await requireUser();
    await new SessionModel(supabase).delete(id as string, userId);
    revalidatePath('/timer');
    revalidatePath('/dashboard');
    revalidatePath('/tasks');
    return actionOk({ id: id as string });
  } catch (e) {
    return actionError(e, 'No se pudo eliminar la sesión.');
  }
}

export async function updateGoalsAction(
  input: unknown
): Promise<ActionResult<{ daily_goal_minutes: number; weekly_goal_minutes: number }>> {
  const parsed = parseInput(updateGoalsSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const { data, error } = await supabase
      .from('profiles')
      .update(parsed.data)
      .eq('id', userId)
      .select('daily_goal_minutes, weekly_goal_minutes')
      .single();
    if (error) throw new Error('No se pudieron guardar las metas.');

    // Las metas se editan en /timer y en Configuración, y el dashboard las muestra.
    revalidatePath('/timer');
    revalidatePath('/configuracion');
    revalidatePath('/dashboard');
    return actionOk(data);
  } catch (e) {
    return actionError(e, 'No se pudieron guardar las metas.');
  }
}
