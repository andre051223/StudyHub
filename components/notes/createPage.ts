import type { SupabaseClient } from '@supabase/supabase-js';
import type { PaperType } from '@/lib/types';

interface CreatePageInput {
  userId: string;
  sectionId: string;
  paper: PaperType;
  /** Posición al final de la sección: número de páginas que ya tiene. */
  position: number;
}

/**
 * Crea una página vacía. Va directa a Supabase (como crear nota antes): solo
 * aplica valores por defecto, y la RLS de la migración 011 comprueba que la
 * sección sea del usuario. Devuelve el id o null si falló.
 */
export async function createPage(
  supabase: SupabaseClient,
  { userId, sectionId, paper, position }: CreatePageInput
): Promise<string | null> {
  const { data, error } = await supabase
    .from('notes')
    .insert({
      user_id: userId,
      section_id: sectionId,
      title: 'Sin título',
      content: {},
      content_text: '',
      tags: [],
      paper_type: paper,
      position,
    })
    .select('id')
    .single();
  if (error || !data) return null;
  return data.id as string;
}
