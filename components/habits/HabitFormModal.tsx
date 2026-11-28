'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Habit, HabitKind } from '@/lib/types';
import { createHabitSchema } from '@/lib/api/schemas';
import { localDayKey } from '@/lib/stats';
import { Modal } from '@/components/shared/Modal';
import { createHabitAction, updateHabitAction } from '@/app/(app)/desarrollo-personal/actions';
import { cn } from '@/lib/utils';
import { HABIT_COLORS, HABIT_ICONS, SCHEDULE_CHIPS } from './habitIcons';

interface Props {
  open: boolean;
  habit?: Habit | null;
  onClose: () => void;
  onSaved: (habit: Habit) => void;
}

type FieldErrors = Partial<Record<string, string>>;

const INPUT =
  'w-full px-3 py-2 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]';

/**
 * Crear o editar un hábito. Valida con el mismo `createHabitSchema` que la
 * Server Action, así cliente y servidor aceptan exactamente lo mismo.
 *
 * Se monta solo mientras está abierto (ver HabitsClient), de modo que el
 * estado inicial sale de `habit` sin efectos de sincronización.
 */
export function HabitFormModal({ open, habit, onClose, onSaved }: Props) {
  const editing = !!habit;
  const [name, setName] = useState(habit?.name ?? '');
  const [color, setColor] = useState(habit?.color ?? '#67b31f');
  const [icon, setIcon] = useState<string | null>(habit?.icon ?? 'sprout');
  const [kind, setKind] = useState<HabitKind>(habit?.kind ?? 'boolean');
  const [target, setTarget] = useState(habit?.target_value != null ? String(habit.target_value) : '');
  const [unit, setUnit] = useState(habit?.unit ?? '');
  const [days, setDays] = useState<number[]>(habit?.schedule_days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [startDate, setStartDate] = useState(habit?.start_date ?? localDayKey(new Date()));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  function toggleDay(value: number) {
    setDays((prev) => (prev.includes(value) ? prev.filter((d) => d !== value) : [...prev, value]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericTarget = target.trim() === '' ? null : Number(target.replace(',', '.'));

    const values = {
      name,
      color,
      icon,
      kind,
      target_value: kind === 'quantity' ? numericTarget : null,
      unit: kind === 'quantity' ? unit : null,
      schedule_days: days,
      start_date: startDate,
    };

    const parsed = createHabitSchema.safeParse(values);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setSaving(true);

    const result = editing
      ? await updateHabitAction(habit.id, parsed.data)
      : await createHabitAction(parsed.data);
    setSaving(false);

    if (!result.ok) {
      if (result.fieldErrors) {
        setErrors(
          Object.fromEntries(Object.entries(result.fieldErrors).map(([k, v]) => [k, v[0]]))
        );
      }
      toast.error(result.error);
      return;
    }

    toast.success(editing ? 'Hábito actualizado' : 'Hábito creado');
    onSaved(result.data);
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Editar hábito' : 'Nuevo hábito'} size="md">
      <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5" noValidate>
        <div>
          <label htmlFor="habit-name" className="block text-sm font-medium text-[var(--color-text)] mb-1">
            Nombre
          </label>
          <input
            id="habit-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="Ej. Leer, Beber agua, Meditar…"
            autoFocus
            className={INPUT}
          />
          {errors.name && <p className="mt-1 text-xs text-red-500 dark:text-red-400">{errors.name}</p>}
        </div>

        <fieldset>
          <legend className="block text-sm font-medium text-[var(--color-text)] mb-2">Tipo</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'boolean', title: 'Sí o no', hint: 'Lo hice o no lo hice' },
                { value: 'quantity', title: 'Cuantitativo', hint: 'Con una meta numérica' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setKind(opt.value)}
                aria-pressed={kind === opt.value}
                className={cn(
                  'text-left rounded-lg border px-3 py-2 transition-colors',
                  kind === opt.value
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)]'
                    : 'border-[var(--color-gray-border)] hover:bg-[var(--color-gray-light)]'
                )}
              >
                <span className="block text-sm font-medium text-[var(--color-text)]">{opt.title}</span>
                <span className="block text-meta">{opt.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {kind === 'quantity' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="habit-target" className="block text-sm font-medium text-[var(--color-text)] mb-1">
                Meta diaria
              </label>
              <input
                id="habit-target"
                inputMode="decimal"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="8"
                className={INPUT}
              />
              {errors.target_value && (
                <p className="mt-1 text-xs text-red-500 dark:text-red-400">{errors.target_value}</p>
              )}
            </div>
            <div>
              <label htmlFor="habit-unit" className="block text-sm font-medium text-[var(--color-text)] mb-1">
                Unidad <span className="text-[var(--color-gray-mid)] font-normal">(opcional)</span>
              </label>
              <input
                id="habit-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                maxLength={20}
                placeholder="vasos, min, páginas"
                className={INPUT}
              />
              {errors.unit && <p className="mt-1 text-xs text-red-500 dark:text-red-400">{errors.unit}</p>}
            </div>
          </div>
        )}

        <fieldset>
          <legend className="block text-sm font-medium text-[var(--color-text)] mb-2">Días programados</legend>
          <div className="flex flex-wrap gap-2">
            {SCHEDULE_CHIPS.map((chip) => {
              const active = days.includes(chip.value);
              return (
                <button
                  key={chip.value}
                  type="button"
                  onClick={() => toggleDay(chip.value)}
                  aria-pressed={active}
                  aria-label={chip.name}
                  className={cn(
                    'w-10 h-10 rounded-full text-sm font-medium border transition-colors',
                    active
                      ? 'bg-[var(--color-primary)] border-[var(--color-primary)] text-[var(--color-on-primary)]'
                      : 'border-[var(--color-gray-border)] text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
                  )}
                >
                  {chip.letter}
                </button>
              );
            })}
          </div>
          {errors.schedule_days && (
            <p className="mt-1 text-xs text-red-500 dark:text-red-400">{errors.schedule_days}</p>
          )}
        </fieldset>

        <div>
          <label htmlFor="habit-start" className="block text-sm font-medium text-[var(--color-text)] mb-1">
            Fecha de inicio
          </label>
          <input
            id="habit-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={INPUT}
          />
          {errors.start_date && (
            <p className="mt-1 text-xs text-red-500 dark:text-red-400">{errors.start_date}</p>
          )}
        </div>

        <fieldset>
          <legend className="block text-sm font-medium text-[var(--color-text)] mb-2">Color</legend>
          <div className="flex items-center gap-2 flex-wrap">
            {HABIT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                aria-pressed={color === c}
                className={cn(
                  'w-7 h-7 rounded-full transition-transform',
                  color === c ? 'scale-110 ring-2 ring-offset-2 ring-[var(--color-text)] ring-offset-[var(--color-surface)]' : 'hover:scale-110'
                )}
                style={{ backgroundColor: c }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-7 h-7 rounded cursor-pointer border border-[var(--color-gray-border)]"
              title="Color personalizado"
              aria-label="Color personalizado"
            />
          </div>
        </fieldset>

        <fieldset>
          <legend className="block text-sm font-medium text-[var(--color-text)] mb-2">Icono</legend>
          <div className="grid grid-cols-8 gap-1.5">
            {Object.entries(HABIT_ICONS).map(([key, { icon: Icon, label }]) => (
              <button
                key={key}
                type="button"
                onClick={() => setIcon(key)}
                aria-label={label}
                aria-pressed={icon === key}
                title={label}
                className={cn(
                  'h-9 rounded-lg flex items-center justify-center border transition-colors',
                  icon === key
                    ? 'border-transparent text-white'
                    : 'border-[var(--color-gray-border)] text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
                )}
                style={icon === key ? { backgroundColor: color } : undefined}
              >
                <Icon size={16} />
              </button>
            ))}
          </div>
        </fieldset>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm text-[var(--color-text-soft)] border border-[var(--color-gray-border)] rounded-lg hover:bg-[var(--color-gray-light)] transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display rounded-lg hover:bg-[var(--color-primary-dark)] disabled:opacity-60 transition-colors flex items-center gap-2"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {editing ? 'Guardar cambios' : 'Crear hábito'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
