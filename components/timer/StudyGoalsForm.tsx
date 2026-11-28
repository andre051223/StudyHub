'use client';

import { useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { updateGoalsAction } from '@/app/(app)/timer/actions';
import { cn } from '@/lib/utils';

export interface StudyGoalsValue {
  daily_goal_minutes: number;
  weekly_goal_minutes: number;
}

interface Props {
  dailyGoal: number;
  weeklyGoal: number;
  /** Se llama con lo que confirmó el servidor, no con lo tecleado. */
  onSaved?: (goals: StudyGoalsValue) => void;
  /** Si se pasa, aparece «Cancelar» (edición en línea de /timer). */
  onCancel?: () => void;
  /** Prefijo de los `id` de los campos: el formulario puede aparecer en dos pantallas. */
  idPrefix?: string;
  className?: string;
}

const INPUT =
  'w-full px-3 py-2 text-sm rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]';

/**
 * Formulario de las metas diaria y semanal.
 *
 * Lo comparten la pestaña «Metas» de /timer (edición en línea, con Cancelar)
 * y Configuración › Metas de estudio (siempre visible). Los rangos no se
 * repiten aquí: los valida `updateGoalsSchema` en `updateGoalsAction`, que
 * replica los CHECK de la migración 003. Los `min`/`max` de los campos son
 * solo una ayuda del navegador.
 */
export function StudyGoalsForm({
  dailyGoal,
  weeklyGoal,
  onSaved,
  onCancel,
  idPrefix = 'goals',
  className,
}: Props) {
  const [saved, setSaved] = useState({ daily: dailyGoal, weekly: weeklyGoal });
  const [daily, setDaily] = useState(dailyGoal);
  const [weekly, setWeekly] = useState(weeklyGoal);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const dirty = daily !== saved.daily || weekly !== saved.weekly;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const result = await updateGoalsAction({
      daily_goal_minutes: daily,
      weekly_goal_minutes: weekly,
    });
    setSaving(false);

    if (!result.ok) {
      setFieldErrors(result.fieldErrors ?? {});
      toast.error(result.error);
      return;
    }
    setFieldErrors({});
    setSaved({ daily: result.data.daily_goal_minutes, weekly: result.data.weekly_goal_minutes });
    setDaily(result.data.daily_goal_minutes);
    setWeekly(result.data.weekly_goal_minutes);
    onSaved?.(result.data);
    toast.success('Metas actualizadas');
  }

  function handleCancel() {
    setDaily(saved.daily);
    setWeekly(saved.weekly);
    setFieldErrors({});
    onCancel?.();
  }

  const dailyId = `${idPrefix}-daily`;
  const weeklyId = `${idPrefix}-weekly`;
  const dailyError = fieldErrors.daily_goal_minutes?.[0];
  const weeklyError = fieldErrors.weekly_goal_minutes?.[0];

  return (
    <form onSubmit={handleSubmit} className={cn('space-y-3', className)} noValidate>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={dailyId} className="block text-xs text-[var(--color-text-soft)] mb-1">
            Meta diaria (min)
          </label>
          <input
            id={dailyId}
            type="number"
            inputMode="numeric"
            min={5}
            max={480}
            step={5}
            value={daily}
            onChange={(e) => setDaily(Number(e.target.value))}
            aria-invalid={dailyError ? true : undefined}
            aria-describedby={dailyError ? `${dailyId}-error` : `${dailyId}-hint`}
            className={INPUT}
          />
          {dailyError ? (
            <p id={`${dailyId}-error`} className="mt-1 text-xs text-red-600 dark:text-red-400">{dailyError}</p>
          ) : (
            <p id={`${dailyId}-hint`} className="mt-1 text-xs text-[var(--color-gray-mid)]">Entre 5 y 480 minutos.</p>
          )}
        </div>
        <div>
          <label htmlFor={weeklyId} className="block text-xs text-[var(--color-text-soft)] mb-1">
            Meta semanal (min)
          </label>
          <input
            id={weeklyId}
            type="number"
            inputMode="numeric"
            min={30}
            max={2400}
            step={10}
            value={weekly}
            onChange={(e) => setWeekly(Number(e.target.value))}
            aria-invalid={weeklyError ? true : undefined}
            aria-describedby={weeklyError ? `${weeklyId}-error` : `${weeklyId}-hint`}
            className={INPUT}
          />
          {weeklyError ? (
            <p id={`${weeklyId}-error`} className="mt-1 text-xs text-red-600 dark:text-red-400">{weeklyError}</p>
          ) : (
            <p id={`${weeklyId}-hint`} className="mt-1 text-xs text-[var(--color-gray-mid)]">Entre 30 y 2400 minutos.</p>
          )}
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || (!dirty && !onCancel)}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display rounded-lg hover:bg-[var(--color-primary-dark)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Guardar
        </button>
        {(onCancel || dirty) && (
          <button
            type="button"
            onClick={handleCancel}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-[var(--color-gray-border)] text-[var(--color-text-soft)] rounded-lg hover:bg-[var(--color-gray-light)] transition-colors"
          >
            <X size={14} />
            {onCancel ? 'Cancelar' : 'Descartar'}
          </button>
        )}
      </div>
    </form>
  );
}
