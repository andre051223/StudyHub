import { SupabaseClient } from '@supabase/supabase-js';

export class ModelError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ModelError';
  }
}

/** Filtro adicional de un reordenado: p. ej. solo las secciones de un cuaderno. */
export interface ReorderScope {
  column: string;
  value: string;
}

export abstract class BaseModel {
  constructor(protected readonly supabase: SupabaseClient) {}

  protected handleError(error: { message: string; code?: string }): never {
    throw new ModelError(error.message, error.code);
  }

  /**
   * Reescribe `position` como 0..n-1 siguiendo `orderedIds`. Mismo contrato
   * que `TaskModel.reorder`: se recibe el orden completo y no un delta, así
   * que repetir la operación deja exactamente el mismo estado.
   *
   * Comprueba antes de escribir que todas las filas son del usuario (y del
   * `scope`, si se indica): si alguna no lo es, no se toca ninguna.
   */
  protected async reorderRows(
    table: string,
    orderedIds: string[],
    userId: string,
    messages: { duplicated: string; missing: string },
    scope?: ReorderScope
  ): Promise<void> {
    if (orderedIds.length === 0) return;
    if (new Set(orderedIds).size !== orderedIds.length) throw new Error(messages.duplicated);

    let ownership = this.supabase.from(table).select('id').eq('user_id', userId).in('id', orderedIds);
    if (scope) ownership = ownership.eq(scope.column, scope.value);
    const { data: owned, error: ownershipError } = await ownership;
    if (ownershipError) this.handleError(ownershipError);
    if ((owned?.length ?? 0) !== orderedIds.length) throw new Error(messages.missing);

    // PostgREST no expone un UPDATE ... FROM (VALUES ...): una consulta por
    // fila. El cliente ya pintó el orden de forma optimista.
    const results = await Promise.all(
      orderedIds.map((id, position) =>
        this.supabase.from(table).update({ position }).eq('id', id).eq('user_id', userId)
      )
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) this.handleError(failed.error);
  }
}
