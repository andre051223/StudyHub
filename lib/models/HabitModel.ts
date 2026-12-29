import { SupabaseClient } from '@supabase/supabase-js';
import type { Habit, HabitKind, HabitLog } from '@/lib/types';
import { BaseModel } from './BaseModel';

export interface CreateHabitInput {
  name: string;
  color: string;
  icon?: string | null;
  kind: HabitKind;
  target_value?: number | null;
  unit?: string | null;
  schedule_days: number[];
  /** Fecha local `YYYY-MM-DD`; la calcula el cliente con localDayKey(). */
  start_date: string;
}

export type UpdateHabitInput = Partial<CreateHabitInput>;

/**
 * Hábitos del tracker de Desarrollo personal (migración 010).
 *
 * Reglas que viven aquí y no en el cliente:
 * - El nombre se recorta y la unidad vacía pasa a null.
 * - Un hábito de sí/no no tiene meta ni unidad: al crear o cambiar el tipo a
 *   `boolean` se limpian, para no chocar con el CHECK `habits_target_by_kind`.
 * - `position` nueva = número de hábitos, así el nuevo queda al final.
 *
 * Los registros diarios (`habit_logs`) no pasan por este modelo al escribir:
 * marcar un día es un cambio de estado de alta frecuencia y va directo a
 * Supabase con upsert (ver la tabla de §5.5 en markdown/CLAUDE.md).
 */
export class HabitModel extends BaseModel {
  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  /** Activos y archivados, en el orden manual del usuario. */
  async findAllByUser(userId: string): Promise<Habit[]> {
    const { data, error } = await this.supabase
      .from('habits')
      .select('*')
      .eq('user_id', userId)
      .order('position')
      .order('created_at');
    if (error) this.handleError(error);
    return (data ?? []).map(normalizeHabit);
  }

  async findById(id: string, userId: string): Promise<Habit | null> {
    const { data, error } = await this.supabase
      .from('habits')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error);
    return data ? normalizeHabit(data) : null;
  }

  async create(input: CreateHabitInput, userId: string): Promise<Habit> {
    const name = input.name.trim();
    if (!name) throw new Error('El nombre del hábito es obligatorio.');

    const { count, error: countError } = await this.supabase
      .from('habits')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (countError) this.handleError(countError);

    const isQuantity = input.kind === 'quantity';
    const { data, error } = await this.supabase
      .from('habits')
      .insert({
        user_id: userId,
        name,
        color: input.color,
        icon: input.icon || null,
        kind: input.kind,
        target_value: isQuantity ? (input.target_value ?? null) : null,
        unit: isQuantity ? cleanUnit(input.unit) : null,
        schedule_days: input.schedule_days,
        start_date: input.start_date,
        position: count ?? 0,
      })
      .select('*')
      .single();
    if (error) this.handleError(error);
    return normalizeHabit(data);
  }

  async update(id: string, input: UpdateHabitInput, userId: string): Promise<Habit> {
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new Error('El nombre del hábito es obligatorio.');
      patch.name = name;
    }
    if (input.color !== undefined) patch.color = input.color;
    if (input.icon !== undefined) patch.icon = input.icon || null;
    if (input.schedule_days !== undefined) patch.schedule_days = input.schedule_days;
    if (input.start_date !== undefined) patch.start_date = input.start_date;
    if (input.kind !== undefined) patch.kind = input.kind;

    if (input.kind === 'boolean') {
      patch.target_value = null;
      patch.unit = null;
    } else {
      if (input.target_value !== undefined) patch.target_value = input.target_value;
      if (input.unit !== undefined) patch.unit = cleanUnit(input.unit);
    }

    return this.patch(id, patch, userId);
  }

  /** Archivar conserva el historial; el hábito deja de contar desde hoy. */
  async archive(id: string, userId: string): Promise<Habit> {
    return this.patch(id, { archived_at: new Date().toISOString() }, userId);
  }

  async restore(id: string, userId: string): Promise<Habit> {
    return this.patch(id, { archived_at: null }, userId);
  }

  /** Borra el hábito y, por ON DELETE CASCADE, todos sus registros. */
  async delete(id: string, userId: string): Promise<void> {
    const { error, count } = await this.supabase
      .from('habits')
      .delete({ count: 'exact' })
      .eq('id', id)
      .eq('user_id', userId);
    if (error) this.handleError(error);
    if (count === 0) throw new Error('Hábito no encontrado.');
  }

  /**
   * Orden manual completo. Igual que `TaskModel.reorder`: se recibe la lista
   * entera, así repetir la operación deja el mismo estado.
   */
  async reorder(orderedIds: string[], userId: string): Promise<void> {
    await this.reorderRows('habits', orderedIds, userId, {
      duplicated: 'El orden recibido contiene hábitos repetidos.',
      missing: 'Alguno de los hábitos ya no existe.',
    });
  }

  /** Registros entre dos fechas locales `YYYY-MM-DD`, ambas incluidas. */
  async findLogs(userId: string, from: string, to: string): Promise<HabitLog[]> {
    const { data, error } = await this.supabase
      .from('habit_logs')
      .select('*')
      .eq('user_id', userId)
      .gte('log_date', from)
      .lte('log_date', to);
    if (error) this.handleError(error);
    return (data ?? []).map((log) => ({ ...log, value: Number(log.value), skipped: log.skipped === true }));
  }

  private async patch(id: string, patch: Record<string, unknown>, userId: string): Promise<Habit> {
    const { data, error } = await this.supabase
      .from('habits')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error);
    if (!data) throw new Error('Hábito no encontrado.');
    return normalizeHabit(data);
  }
}

function cleanUnit(unit: string | null | undefined): string | null {
  const trimmed = unit?.trim();
  return trimmed ? trimmed : null;
}

/**
 * PostgREST devuelve `numeric` como número salvo en valores enormes, en los
 * que lo devuelve como texto. Se normaliza para que lib/habits.ts siempre
 * reciba números.
 */
function normalizeHabit(row: Habit): Habit {
  return {
    ...row,
    target_value: row.target_value === null ? null : Number(row.target_value),
    schedule_days: (row.schedule_days ?? []).map(Number),
  };
}
