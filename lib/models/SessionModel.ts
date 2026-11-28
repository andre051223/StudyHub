import { SupabaseClient } from '@supabase/supabase-js';
import type { StudySession, StudyMode, FocusRating } from '@/lib/types';
import { FIRST_STATS_YEAR, summarize, type StatsSession } from '@/lib/stats';
import { BaseModel } from './BaseModel';

/** Mínimo de una sesión de «Trabajo profundo» (modo `simple`). */
export const MIN_TIMER_MINUTES = 10;

/**
 * Máximo de una sesión *nueva* de «Trabajo profundo». Lo usan el selector de
 * duración, el anillo del reloj y la validación de creación.
 */
export const MAX_DEEP_WORK_MINUTES = 45;

/**
 * Máximo que tenía el temporizador antes del límite de 45 min. Las sesiones
 * `simple` guardadas hasta entonces pueden planear hasta 120 min y siguen
 * siendo válidas: ver la regla de edición de `PLANNED_RANGE`.
 */
export const LEGACY_MAX_TIMER_MINUTES = 120;

/** Límites que tenía el bloque de foco del Pomodoro (migración 009). Solo histórico. */
export const MIN_POMODORO_FOCUS_MINUTES = 5;
export const MAX_POMODORO_FOCUS_MINUTES = 90;

/** Mensaje al intentar crear una sesión con el modo retirado. */
export const POMODORO_RETIRED_MESSAGE =
  'El modo Pomodoro ya no está disponible. Usa «Trabajo profundo» o el cronómetro.';

/**
 * Tope de tiempo realmente estudiado en una sola sesión.
 *
 * Existe sobre todo por el registro manual: escribir «600» en el campo de
 * minutos es un error de tecleo plausible, y una sesión de diez horas
 * desplaza la media diaria del mes entero. El cronómetro tampoco tiene
 * ninguna razón legítima para pasar de un día.
 */
export const MAX_SESSION_SECONDS = 24 * 60 * 60;

type PlannedRange = { min: number; max: number } | null;

/**
 * Regla de la duración *planeada* según el modo y la operación.
 *
 * - `null`: el modo no planea nada y `duration_minutes` debe ser null.
 *   `stopwatch` cuenta hacia arriba sin meta y `manual` se escribe después de
 *   estudiar: en ninguno de los dos existe un plan que validar.
 * - `'retired'`: el modo ya no admite sesiones nuevas.
 *
 * **Criterio crear/editar.** Crear aplica las reglas de hoy: «Trabajo
 * profundo» va de 10 a 45 min y el Pomodoro está retirado. Editar corrige una
 * sesión que ya existe y se valida con el rango que regía cuando se creó: la
 * base no guarda con qué versión se grabó cada fila, así que la edición
 * conserva el rango histórico más amplio de cada modo (10–120 en `simple`,
 * 5–90 en `pomodoro`). Si editar usara el máximo nuevo, corregir la hora de
 * una sesión antigua de 60 min fallaría por una regla que no existía cuando
 * se estudió. El CHECK de la base (1–1440) no cambia.
 */
const PLANNED_RANGE: Record<
  StudyMode,
  { create: PlannedRange | 'retired'; edit: PlannedRange }
> = {
  simple: {
    create: { min: MIN_TIMER_MINUTES, max: MAX_DEEP_WORK_MINUTES },
    edit: { min: MIN_TIMER_MINUTES, max: LEGACY_MAX_TIMER_MINUTES },
  },
  pomodoro: {
    create: 'retired',
    edit: { min: MIN_POMODORO_FOCUS_MINUTES, max: MAX_POMODORO_FOCUS_MINUTES },
  },
  stopwatch: { create: null, edit: null },
  manual: { create: null, edit: null },
};

export interface CreateSessionInput {
  /**
   * Id generado por el cliente al arrancar el reloj. Hace el guardado
   * idempotente: si la misma sesión llega dos veces (reintento, doble clic),
   * el segundo insert choca con la PK y se devuelve la fila ya guardada.
   */
  id?: string;
  category_id?: string | null;
  /** Tarea sobre la que se estudió. Null = sesión suelta (migración 006). */
  task_id?: string | null;
  /** Null en modo cronómetro: no hay duración planeada. */
  duration_minutes: number | null;
  actual_duration_seconds: number;
  mode: StudyMode;
  pomodoro_cycles_completed?: number;
  started_at: string;
  completed_at?: string | null;
  notes?: string | null;
  focus_rating?: FocusRating | null;
}

/**
 * Campos editables de una sesión ya guardada.
 *
 * `mode` no está: es un hecho sobre cómo se midió el tiempo. Si se pudiera
 * reescribir, el historial perdería la única marca que separa lo cronometrado
 * de lo registrado a mano.
 */
export interface UpdateSessionInput {
  category_id?: string | null;
  task_id?: string | null;
  duration_minutes?: number | null;
  actual_duration_seconds?: number;
  started_at?: string;
  completed_at?: string | null;
  notes?: string | null;
  focus_rating?: FocusRating | null;
}

export interface SessionStats {
  totalMinutesThisWeek: number;
  currentStreak: number;
  topCategoryThisMonth: string | null;
  dailyAverage: number;
}

export class SessionModel extends BaseModel {
  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  async findAllByUser(userId: string, limit = 50): Promise<StudySession[]> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .select('*, category:categories(name, color), task:tasks(id, title)')
      .eq('user_id', userId)
      .order('started_at', { ascending: false })
      .limit(limit);
    if (error) this.handleError(error);
    return data ?? [];
  }

  async findById(id: string, userId: string): Promise<StudySession | null> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .select('*, category:categories(name, color)')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error);
    return data ?? null;
  }

  /** Duración planeada según el modo y la operación; ver `PLANNED_RANGE`. */
  private validatePlanned(
    mode: StudyMode,
    plannedMinutes: number | null | undefined,
    operation: 'create' | 'edit'
  ): void {
    const rule = PLANNED_RANGE[mode][operation];
    if (rule === 'retired') throw new Error(POMODORO_RETIRED_MESSAGE);
    const range = rule;
    const planned = plannedMinutes ?? null;

    if (!range) {
      if (planned !== null) {
        throw new Error('Este modo no tiene una duración planeada.');
      }
      return;
    }

    if (planned === null || planned < range.min || planned > range.max) {
      throw new Error(`La duración debe estar entre ${range.min} y ${range.max} minutos.`);
    }
  }

  private validateElapsed(seconds: number): void {
    if (seconds < 0) {
      throw new Error('El tiempo transcurrido no puede ser negativo.');
    }
    if (seconds > MAX_SESSION_SECONDS) {
      throw new Error('Una sesión no puede durar más de 24 horas.');
    }
  }

  async create(input: CreateSessionInput, userId: string): Promise<StudySession> {
    // Rechaza también las sesiones nuevas de Pomodoro (modo retirado).
    this.validatePlanned(input.mode, input.duration_minutes, 'create');
    this.validateElapsed(input.actual_duration_seconds);

    const { data, error } = await this.supabase
      .from('study_sessions')
      .insert({
        ...(input.id ? { id: input.id } : {}),
        user_id: userId,
        category_id: input.category_id ?? null,
        task_id: input.task_id ?? null,
        duration_minutes: input.duration_minutes,
        actual_duration_seconds: input.actual_duration_seconds,
        mode: input.mode,
        pomodoro_cycles_completed: input.pomodoro_cycles_completed ?? 0,
        started_at: input.started_at,
        completed_at: input.completed_at ?? null,
        notes: input.notes ?? null,
        focus_rating: input.focus_rating ?? null,
      })
      .select('*, category:categories(name, color), task:tasks(id, title)')
      .single();
    if (error) {
      // 23505 = clave duplicada: esta sesión ya se guardó con ese id.
      if (error.code === '23505' && input.id) return this.findOwned(input.id, userId);
      this.handleError(error);
    }
    return data;
  }

  private async findOwned(id: string, userId: string): Promise<StudySession> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .select('*, category:categories(name, color), task:tasks(id, title)')
      .eq('id', id)
      .eq('user_id', userId)
      .single();
    if (error) this.handleError(error);
    return data;
  }

  /**
   * Corrige una sesión ya guardada.
   *
   * Sin esto, olvidarse de detener el cronómetro dejaba una sesión inflada que
   * falseaba para siempre la racha, el promedio y el desglose por categoría,
   * sin ninguna forma de arreglarlo desde la app.
   *
   * Se relee la fila antes de escribir porque las reglas de duración dependen
   * del modo, y el modo no viaja en la entrada: es la propia sesión la que
   * dice contra qué rango hay que validar la duración planeada.
   */
  async update(
    id: string,
    input: UpdateSessionInput,
    userId: string
  ): Promise<StudySession> {
    const current = await this.findById(id, userId);
    if (!current) throw new Error('Sesión no encontrada.');

    if (input.duration_minutes !== undefined) {
      this.validatePlanned(current.mode, input.duration_minutes, 'edit');
    }
    if (input.actual_duration_seconds !== undefined) {
      this.validateElapsed(input.actual_duration_seconds);
    }

    // Solo las claves presentes: un `undefined` en el objeto de update de
    // PostgREST se serializa como null y borraría el valor existente.
    const updates: Record<string, unknown> = {};
    for (const key of [
      'category_id',
      'task_id',
      'duration_minutes',
      'actual_duration_seconds',
      'started_at',
      'completed_at',
      'notes',
      'focus_rating',
    ] as const) {
      if (input[key] !== undefined) updates[key] = input[key];
    }
    if (Object.keys(updates).length === 0) return current;

    const { data, error } = await this.supabase
      .from('study_sessions')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*, category:categories(name, color), task:tasks(id, title)')
      .single();
    if (error) this.handleError(error);
    return data;
  }

  async delete(id: string, userId: string): Promise<void> {
    const current = await this.findById(id, userId);
    if (!current) throw new Error('Sesión no encontrada.');

    const { error } = await this.supabase
      .from('study_sessions')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) this.handleError(error);
  }

  /**
   * Sesiones completadas de los últimos `days` días, con las columnas mínimas
   * que necesitan los cálculos de `lib/stats.ts`.
   *
   * Es la consulta que alimenta todas las estadísticas. La ventana está
   * acotada para que el payload no crezca sin límite, pero es lo bastante
   * amplia como para que la racha y el promedio no se corten: antes las
   * pantallas derivaban estos números de las últimas 50 sesiones, así que a
   * los dos meses de uso la racha se rompía en el borde de esa ventana.
   */
  async findForStats(userId: string, days = 365): Promise<StatsSession[]> {
    const from = new Date();
    from.setDate(from.getDate() - days);
    from.setHours(0, 0, 0, 0);
    // El filtro «Año» deja consultar cualquier año desde FIRST_STATS_YEAR, así
    // que la ventana nunca empieza después del 1 de enero de ese año.
    const firstYearStart = new Date(FIRST_STATS_YEAR, 0, 1);
    if (firstYearStart < from) from.setTime(firstYearStart.getTime());

    const { data, error } = await this.supabase
      .from('study_sessions')
      .select(
        'id, started_at, actual_duration_seconds, completed_at, category_id, focus_rating, category:categories(name, color)'
      )
      .eq('user_id', userId)
      .not('completed_at', 'is', null)
      .gte('started_at', from.toISOString())
      .order('started_at', { ascending: false });
    if (error) this.handleError(error);
    return (data ?? []) as StatsSession[];
  }

  async getStats(userId: string): Promise<SessionStats> {
    const summary = summarize(await this.findForStats(userId));

    return {
      totalMinutesThisWeek: summary.minutesThisWeek,
      currentStreak: summary.currentStreak,
      topCategoryThisMonth: summary.topCategoryThisMonth,
      dailyAverage: summary.dailyAverage,
    };
  }

  /**
   * Segundos estudiados por tarea, para el usuario dado.
   *
   * PostgREST no expone `GROUP BY`, así que la agregación se hace aquí sobre
   * las columnas mínimas. Solo se traen las sesiones completadas y con tarea
   * —el índice parcial `sessions_task_idx` cubre exactamente ese filtro—, que
   * son una fracción del historial: una sesión suelta no dice nada sobre
   * ninguna tarea.
   */
  async studiedSecondsByTask(userId: string): Promise<Map<string, number>> {
    const { data, error } = await this.supabase
      .from('study_sessions')
      .select('task_id, actual_duration_seconds')
      .eq('user_id', userId)
      .not('task_id', 'is', null)
      .not('completed_at', 'is', null);
    if (error) this.handleError(error);

    const totals = new Map<string, number>();
    for (const row of (data ?? []) as { task_id: string; actual_duration_seconds: number }[]) {
      totals.set(row.task_id, (totals.get(row.task_id) ?? 0) + (row.actual_duration_seconds ?? 0));
    }
    return totals;
  }
}
