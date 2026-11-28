'use server';

import { revalidatePath } from 'next/cache';
import { updateProfileSchema } from '@/lib/api/schemas';
import type { Profile } from '@/lib/types';
import {
  requireUser,
  parseInput,
  actionOk,
  actionError,
  type ActionResult,
} from '@/lib/api/actions';

type ProfileFields = Pick<Profile, 'full_name' | 'racing_number' | 'favorite_team'>;

export async function updateProfileAction(input: unknown): Promise<ActionResult<ProfileFields>> {
  const parsed = parseInput(updateProfileSchema, input);
  if (!parsed.ok) return parsed.result;

  // Solo se escriben los campos que llegan: `racing_number` y `favorite_team`
  // son opcionales, y omitirlos no debe borrarlos.
  const { full_name, racing_number, favorite_team } = parsed.data;
  const changes: Partial<ProfileFields> = { full_name };
  if (racing_number !== undefined) changes.racing_number = racing_number;
  if (favorite_team !== undefined) changes.favorite_team = favorite_team;

  try {
    const { supabase, userId } = await requireUser();
    const { data, error } = await supabase
      .from('profiles')
      .update(changes)
      .eq('id', userId)
      .select('full_name, racing_number, favorite_team')
      .single();
    if (error) throw new Error('No se pudo guardar el perfil.');

    // El nombre, el avatar y el acento del equipo se muestran en la barra
    // lateral, que vive en el layout de (app).
    revalidatePath('/', 'layout');
    return actionOk(data as ProfileFields);
  } catch (e) {
    return actionError(e, 'No se pudo guardar el perfil.');
  }
}
