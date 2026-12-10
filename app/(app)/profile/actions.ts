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

type ProfileFields = Pick<Profile, 'full_name'>;

export async function updateProfileAction(input: unknown): Promise<ActionResult<ProfileFields>> {
  const parsed = parseInput(updateProfileSchema, input);
  if (!parsed.ok) return parsed.result;

  try {
    const { supabase, userId } = await requireUser();
    const { data, error } = await supabase
      .from('profiles')
      .update({ full_name: parsed.data.full_name })
      .eq('id', userId)
      .select('full_name')
      .single();
    if (error) throw new Error('No se pudo guardar el perfil.');

    // El nombre y el avatar se muestran en la barra lateral, que vive en el
    // layout de (app).
    revalidatePath('/', 'layout');
    return actionOk(data as ProfileFields);
  } catch (e) {
    return actionError(e, 'No se pudo guardar el perfil.');
  }
}
