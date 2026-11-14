import { SupabaseClient } from '@supabase/supabase-js';
import type { Note, PaperType } from '@/lib/types';
import { BaseModel } from './BaseModel';
import type { SearchHit } from './SearchModel';

export interface CreateNoteInput {
  title?: string;
  /** Sin sección, la base la asigna a «Notas rápidas › General» (migración 011). */
  section_id?: string;
  paper_type?: PaperType;
  paper_spacing?: number;
  content?: Record<string, unknown>;
  content_text?: string;
  tags?: string[];
}

export interface UpdateNoteInput {
  title?: string;
  /** Mover la página a otra sección. */
  section_id?: string;
  paper_type?: PaperType;
  paper_spacing?: number;
  content?: Record<string, unknown>;
  content_text?: string;
  tags?: string[];
}

export class NoteModel extends BaseModel {
  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  async findAllByUser(userId: string): Promise<Partial<Note>[]> {
    const { data, error } = await this.supabase
      .from('notes')
      .select('id, user_id, section_id, title, content_text, tags, paper_type, position, created_at, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });
    if (error) this.handleError(error);
    return data ?? [];
  }

  async findById(id: string, userId: string): Promise<Note | null> {
    const { data, error } = await this.supabase
      .from('notes')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error);
    return data ?? null;
  }

  /**
   * Búsqueda de texto sobre las notas del usuario.
   *
   * La versión anterior filtraba con
   * `.or('title.ilike.%q%,content_text.ilike.%q%')`, lo que tenía tres
   * problemas a la vez:
   *
   * 1. Un `ILIKE '%…%'` no puede usar el índice GIN `notes_search_idx` que la
   *    migración 001 creó justo para esto, así que hacía barrido completo.
   * 2. Interpolaba el término dentro de la sintaxis de filtros de PostgREST
   *    sin escaparlo: una coma o un paréntesis en la búsqueda rompían el
   *    filtro o cambiaban su significado.
   * 3. No entiende de idioma: buscar «exámenes» no encontraba «examen».
   *
   * Ahora delega en la función `search_everything` (migración 007), que hace
   * full-text en español con prefijo y recibe el término como parámetro, no
   * como parte de la consulta. Se queda solo con las notas; la paleta de
   * comandos usa la misma función sin ese filtro (ver SearchModel).
   */
  async search(query: string, limit = 20): Promise<SearchHit[]> {
    const { data, error } = await this.supabase.rpc('search_everything', {
      q: query,
      max_results: limit,
    });
    if (error) this.handleError(error);
    return ((data ?? []) as SearchHit[]).filter((hit) => hit.kind === 'note');
  }

  /**
   * Página nueva al final de su sección. Si no se indica sección, la base la
   * asigna a la sección por defecto y la posición se queda en 0.
   */
  async create(input: CreateNoteInput, userId: string): Promise<Note> {
    let position = 0;
    if (input.section_id) {
      await this.assertSectionOwned(input.section_id, userId);
      position = await this.countInSection(input.section_id, userId);
    }

    const { data, error } = await this.supabase
      .from('notes')
      .insert({
        title: input.title ?? 'Sin título',
        section_id: input.section_id,
        paper_type: input.paper_type ?? 'ruled',
        paper_spacing: input.paper_spacing ?? 32,
        position,
        content: input.content ?? {},
        content_text: input.content_text ?? '',
        tags: input.tags ?? [],
        user_id: userId,
      })
      .select()
      .single();
    if (error) this.handleError(error);
    return data;
  }

  async update(id: string, input: UpdateNoteInput, userId: string): Promise<Note> {
    const note = await this.findById(id, userId);
    if (!note) throw new Error('Nota no encontrada.');

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.title !== undefined) updates.title = input.title;
    if (input.section_id !== undefined && input.section_id !== note.section_id) {
      await this.assertSectionOwned(input.section_id, userId);
      updates.section_id = input.section_id;
      updates.position = await this.countInSection(input.section_id, userId);
    }
    if (input.paper_type !== undefined) updates.paper_type = input.paper_type;
    if (input.paper_spacing !== undefined) updates.paper_spacing = input.paper_spacing;
    if (input.content !== undefined) updates.content = input.content;
    if (input.content_text !== undefined) updates.content_text = input.content_text;
    if (input.tags !== undefined) updates.tags = input.tags;

    const { data, error } = await this.supabase
      .from('notes')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) this.handleError(error);
    return data;
  }

  async delete(id: string, userId: string): Promise<void> {
    const note = await this.findById(id, userId);
    if (!note) throw new Error('Nota no encontrada.');
    const { error } = await this.supabase
      .from('notes')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) this.handleError(error);
  }

  private async assertSectionOwned(sectionId: string, userId: string): Promise<void> {
    const { data, error } = await this.supabase
      .from('notebook_sections')
      .select('id')
      .eq('id', sectionId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error);
    if (!data) throw new Error('Sección no encontrada.');
  }

  private async countInSection(sectionId: string, userId: string): Promise<number> {
    const { count, error } = await this.supabase
      .from('notes')
      .select('*', { count: 'exact', head: true })
      .eq('section_id', sectionId)
      .eq('user_id', userId);
    if (error) this.handleError(error);
    return count ?? 0;
  }
}
