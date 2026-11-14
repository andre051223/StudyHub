import { SupabaseClient } from '@supabase/supabase-js';
import type { NotebookSection } from '@/lib/types';
import { BaseModel } from './BaseModel';

export interface CreateSectionInput {
  notebook_id: string;
  name: string;
  color?: string;
}

export interface UpdateSectionInput {
  name?: string;
  color?: string;
}

/**
 * Secciones de un cuaderno (las pestañas de colores, como en OneNote).
 *
 * Reglas:
 * - El cuaderno tiene que ser del usuario (además de la RLS).
 * - Sin color explícito, la sección hereda el del cuaderno.
 * - Un cuaderno conserva siempre al menos una sección: sin ella no habría
 *   dónde crear páginas.
 * - Borrar una sección borra sus páginas (ON DELETE CASCADE).
 */
export class NotebookSectionModel extends BaseModel {
  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  async findByNotebook(notebookId: string, userId: string): Promise<NotebookSection[]> {
    const { data, error } = await this.supabase
      .from('notebook_sections')
      .select('*')
      .eq('notebook_id', notebookId)
      .eq('user_id', userId)
      .order('position')
      .order('created_at');
    if (error) this.handleError(error);
    return data ?? [];
  }

  async findAllByUser(userId: string): Promise<NotebookSection[]> {
    const { data, error } = await this.supabase
      .from('notebook_sections')
      .select('*')
      .eq('user_id', userId)
      .order('position')
      .order('created_at');
    if (error) this.handleError(error);
    return data ?? [];
  }

  async findById(id: string, userId: string): Promise<NotebookSection | null> {
    const { data, error } = await this.supabase
      .from('notebook_sections')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error);
    return data ?? null;
  }

  async create(input: CreateSectionInput, userId: string): Promise<NotebookSection> {
    const name = input.name.trim();
    if (!name) throw new Error('El nombre de la sección es obligatorio.');

    const { data: notebook, error: notebookError } = await this.supabase
      .from('notebooks')
      .select('id, color')
      .eq('id', input.notebook_id)
      .eq('user_id', userId)
      .maybeSingle();
    if (notebookError) this.handleError(notebookError);
    if (!notebook) throw new Error('Cuaderno no encontrado.');

    const { count, error: countError } = await this.supabase
      .from('notebook_sections')
      .select('*', { count: 'exact', head: true })
      .eq('notebook_id', input.notebook_id)
      .eq('user_id', userId);
    if (countError) this.handleError(countError);

    const { data, error } = await this.supabase
      .from('notebook_sections')
      .insert({
        notebook_id: input.notebook_id,
        user_id: userId,
        name,
        color: input.color ?? notebook.color,
        position: count ?? 0,
      })
      .select('*')
      .single();
    if (error) this.handleError(error);
    return data;
  }

  async update(id: string, input: UpdateSectionInput, userId: string): Promise<NotebookSection> {
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new Error('El nombre de la sección es obligatorio.');
      patch.name = name;
    }
    if (input.color !== undefined) patch.color = input.color;

    const { data, error } = await this.supabase
      .from('notebook_sections')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error);
    if (!data) throw new Error('Sección no encontrada.');
    return data;
  }

  async delete(id: string, userId: string): Promise<void> {
    const section = await this.findById(id, userId);
    if (!section) throw new Error('Sección no encontrada.');

    const { count, error: countError } = await this.supabase
      .from('notebook_sections')
      .select('*', { count: 'exact', head: true })
      .eq('notebook_id', section.notebook_id)
      .eq('user_id', userId);
    if (countError) this.handleError(countError);
    if ((count ?? 0) <= 1) {
      throw new Error('Un cuaderno necesita al menos una sección. Elimina el cuaderno completo o crea otra sección antes.');
    }

    const { error } = await this.supabase
      .from('notebook_sections')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) this.handleError(error);
  }

  async reorder(notebookId: string, orderedIds: string[], userId: string): Promise<void> {
    await this.reorderRows(
      'notebook_sections',
      orderedIds,
      userId,
      {
        duplicated: 'El orden recibido contiene secciones repetidas.',
        missing: 'Alguna de las secciones ya no existe.',
      },
      { column: 'notebook_id', value: notebookId }
    );
  }
}
