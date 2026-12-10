'use client';

import { useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { updatePomodoroAction } from '@/app/(app)/timer/actions';
import type { PomodoroSettings } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props {
  value: PomodoroSettings;
  /**
   * Se llama con lo que confirmó el servidor, no con lo tecleado, para que el
   * reloj (`TimerProvider`) mida exactamente lo que quedó guardado.
   */
  onSaved?: (settings: PomodoroSettings) => void;
  /** Si se pasa, aparece «Cancelar» (edición en línea de /timer). */
  onCancel?: () => void;
  /** Prefijo de los `id` de los campos: el formulario puede aparecer en dos pantallas. */
  idPrefix?: string;
  className?: string;
}

/**
 * Los cuatro campos del Pomodoro. Los rangos son solo una ayuda del
 * navegador: los valida `updatePomodoroSchema` en `updatePomodoroAction`,
 * que replica el CHECK de la migración 009.
 */
const FIELDS: {
  key: keyof PomodoroSettings;
  column: string;
  label: string;
  min: number;
  max: number;
}[] = [
  { key: 'focusMinutes', column: 'pomodoro_focus_minutes', label: 'Foco (min)', min: 5, max: 90 },
  { key: 'breakMinutes', column: 'pomodoro_break_minutes', label: 'Descanso (min)', min: 1, max: 30 },
  { key: 'longBreakMinutes', column: 'pomodoro_long_break_minutes', label: 'Descanso largo (min)', min: 5, max: 60 },
  { key: 'cyclesBeforeLongBreak', column: 'pomodoro_cycles_before_long_break', label: 'Bloques por tanda', min: 2, max: 8 },
];

const INPUT =
  'w-full px-3 py-2 text-sm rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]';

/**
 * Formulario del ciclo Pomodoro: foco, descanso, descanso largo y bloques por
 * tanda. Lo comparten la pestaña «Metas» de /timer (edición en línea, con
 * Cancelar) y Configuración › Pomodoro (siempre visible), igual que
 * `StudyGoalsForm`.
 */
export function PomodoroSettingsForm({
  value,
  onSaved,
  onCancel,
  idPrefix = 'pomodoro',
  className,
}: Props) {
  const [saved, setSaved] = useState(value);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const dirty = FIELDS.some((f) => draft[f.key] !== saved[f.key]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const result = await updatePomodoroAction({
      pomodoro_focus_minutes: draft.focusMinutes,
      pomodoro_break_minutes: draft.breakMinutes,
      pomodoro_long_break_minutes: draft.longBreakMinutes,
      pomodoro_cycles_before_long_break: draft.cyclesBeforeLongBreak,
    });
    setSaving(false);

    if (!result.ok) {
      const errors = result.fieldErrors ?? {};
      setFieldErrors(errors);
      // El error de la regla cruzada (descanso largo ≥ corto) no es de un
      // campo: llega sin `fieldErrors` y se muestra bajo el formulario.
      setFormError(Object.keys(errors).length > 0 ? null : result.error);
      toast.error(result.error);
      return;
    }
    setFieldErrors({});
    setFormError(null);
    setSaved(result.data);
    setDraft(result.data);
    onSaved?.(result.data);
    toast.success('Pomodoro actualizado');
  }

  function handleCancel() {
    setDraft(saved);
    setFieldErrors({});
    setFormError(null);
    onCancel?.();
  }

  return (
    <form onSubmit={handleSubmit} className={cn('space-y-3', className)} noValidate>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {FIELDS.map((field) => {
          const id = `${idPrefix}-${field.key}`;
          const error = fieldErrors[field.column]?.[0];
          return (
            <div key={field.key}>
              <label htmlFor={id} className="block text-xs text-[var(--color-text-soft)] mb-1">
                {field.label}
              </label>
              <input
                id={id}
                type="number"
                inputMode="numeric"
                min={field.min}
                max={field.max}
                value={draft[field.key]}
                onChange={(e) => setDraft((prev) => ({ ...prev, [field.key]: Number(e.target.value) }))}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : `${id}-hint`}
                className={INPUT}
              />
              {error ? (
                <p id={`${id}-error`} className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>
              ) : (
                <p id={`${id}-hint`} className="mt-1 text-xs text-[var(--color-gray-mid)]">
                  De {field.min} a {field.max}.
                </p>
              )}
            </div>
          );
        })}
      </div>
      {formError && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">{formError}</p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || (!dirty && !onCancel)}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] rounded-lg hover:bg-[var(--color-primary-dark)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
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
