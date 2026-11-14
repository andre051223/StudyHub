import { SupabaseClient } from '@supabase/supabase-js';
import type { Notebook, NotebookWithStats, PaperType } from '@/lib/types';
import { BaseModel } from './BaseModel';

export interface CreateNotebookInput {
  name: string;
  color: string;
  default_paper?: PaperType;
}

export type UpdateNotebookInput = Partial<CreateNotebookInput>;

/** Nombre de la sección con la que nace cada cuaderno. */
export const DEFAULT_SECTION_NAME = 'General';

/**
 * Cuadernos de notas (migración 011): Cuaderno → Sección → Página.
 *
 * Reglas que viven aquí:
 * - El nombre se recorta.
 * - Un cuaderno nuevo nace con una sección «General»: sin sección no se
 *   pueden crear páginas.
 * - `position` nueva = número de cuadernos (queda al final).
 * - Borrar un cuaderno borra sus secciones y páginas (ON DELETE CASCADE).
 */
export class NotebookModel extends BaseModel {
  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  async findAllByUser(userId: string): Promise<Notebook[]> {
    const { data, error } = await this.supabase
      .from('notebooks')
      .select('*')
      .eq('user_id', userId)
      .order('position')
      .order('created_at');
    if (error) this.handleError(error);
    return data ?? [];
  }

  /** Cuadernos con número de secciones y páginas y la última edición. */
  async findAllWithStats(userId: string): Promise<NotebookWithStats[]> {
    const [notebooks, sections, pages] = await Promise.all([
      this.findAllByUser(userId),
      this.supabase.from('notebook_sections').select('id, notebook_id').eq('user_id', userId),
      this.supabase.from('notes').select('section_id, updated_at').eq('user_id', userId),
    ]);
    if (sections.error) this.handleError(sections.error);
    if (pages.error) this.handleError(pages.error);

    return withStats(notebooks, sections.data ?? [], pages.data ?? []);
  }

  async findById(id: string, userId: string): Promise<Notebook | null> {
    const { data, error } = await this.supabase
      .from('notebooks')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error);
    return data ?? null;
  }

  async create(input: CreateNotebookInput, userId: string): Promise<Notebook> {
    const name = input.name.trim();
    if (!name) throw new Error('El nombre del cuaderno es obligatorio.');

    const { count, error: countError } = await this.supabase
      .from('notebooks')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (countError) this.handleError(countError);

    const { data, error } = await this.supabase
      .from('notebooks')
      .insert({
        user_id: userId,
        name,
        color: input.color,
        default_paper: input.default_paper ?? 'ruled',
        position: count ?? 0,
      })
      .select('*')
      .single();
    if (error) this.handleError(error);

    const { error: sectionError } = await this.supabase.from('notebook_sections').insert({
      notebook_id: data.id,
      user_id: userId,
      name: DEFAULT_SECTION_NAME,
      color: input.color,
      position: 0,
    });
    if (sectionError) {
      // Sin su sección, el cuaderno quedaría inservible: se deshace.
      await this.supabase.from('notebooks').delete().eq('id', data.id).eq('user_id', userId);
      this.handleError(sectionError);
    }

    return data;
  }

  async update(id: string, input: UpdateNotebookInput, userId: string): Promise<Notebook> {
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new Error('El nombre del cuaderno es obligatorio.');
      patch.name = name;
    }
    if (input.color !== undefined) patch.color = input.color;
    if (input.default_paper !== undefined) patch.default_paper = input.default_paper;

    const { data, error } = await this.supabase
      .from('notebooks')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error);
    if (!data) throw new Error('Cuaderno no encontrado.');
    return data;
  }

  /** Borra el cuaderno con todas sus secciones y páginas. */
  async delete(id: string, userId: string): Promise<void> {
    const { error, count } = await this.supabase
      .from('notebooks')
      .delete({ count: 'exact' })
      .eq('id', id)
      .eq('user_id', userId);
    if (error) this.handleError(error);
    if (count === 0) throw new Error('Cuaderno no encontrado.');
  }

  async reorder(orderedIds: string[], userId: string): Promise<void> {
    await this.reorderRows('notebooks', orderedIds, userId, {
      duplicated: 'El orden recibido contiene cuadernos repetidos.',
      missing: 'Alguno de los cuadernos ya no existe.',
    });
  }

  /**
   * Para usuarios nuevos: si no tienen ningún cuaderno, crea «Notas rápidas»
   * con su sección «General». Delega en la función SQL
   * `studyhub_default_section` (migración 011), la misma que usa el trigger
   * de páginas sin sección, para que solo exista una forma de crearlo y para
   * aprovechar su candado contra creaciones simultáneas.
   */
  async ensureDefaultNotebook(userId: string): Promise<void> {
    const { count, error } = await this.supabase
      .from('notebooks')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (error) this.handleError(error);
    if ((count ?? 0) > 0) return;

    const { error: rpcError } = await this.supabase.rpc('studyhub_default_section', {
      p_user: userId,
    });
    if (rpcError) this.handleError(rpcError);
  }
}

/** Agrega contadores y última edición. Pura, para reutilizarla en la UI. */
export function withStats(
  notebooks: Notebook[],
  sections: { id: string; notebook_id: string }[],
  pages: { section_id: string; updated_at: string }[]
): NotebookWithStats[] {
  const notebookOfSection = new Map(sections.map((s) => [s.id, s.notebook_id]));
  const stats = new Map<string, { sections: number; pages: number; last: string }>();
  for (const nb of notebooks) stats.set(nb.id, { sections: 0, pages: 0, last: nb.updated_at });
  for (const s of sections) {
    const entry = stats.get(s.notebook_id);
    if (entry) entry.sections += 1;
  }
  for (const p of pages) {
    const nbId = notebookOfSection.get(p.section_id);
    const entry = nbId ? stats.get(nbId) : undefined;
    if (!entry) continue;
    entry.pages += 1;
    if (p.updated_at > entry.last) entry.last = p.updated_at;
  }
  return notebooks.map((nb) => {
    const s = stats.get(nb.id)!;
    return { ...nb, section_count: s.sections, page_count: s.pages, last_edited_at: s.last };
  });
}
