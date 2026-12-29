'use client';

import { useMemo, useRef, useState } from 'react';
import { Plus, Sprout } from 'lucide-react';
import { toast } from 'sonner';
import type { Habit, HabitLog } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { upsertHabitLogSchema } from '@/lib/api/schemas';
import { localDayKey } from '@/lib/stats';
import {
  habitMonthRange,
  habitPeriodOf,
  indexLogs,
  logKey,
  logRowOf,
  parseDayKey,
  summarizeHabits,
  trackerDays,
  trackerFloor,
  type HabitDayValue,
  type LogIndex,
} from '@/lib/habits';
import { useLocalToday } from '@/hooks/useLocalToday';
import { useConfirm } from '@/components/shared/ConfirmProvider';
import {
  archiveHabitAction,
  deleteHabitAction,
  reorderHabitsAction,
  restoreHabitAction,
} from '@/app/(app)/desarrollo-personal/actions';
import { HabitMetricCards } from './HabitMetricCards';
import { HabitTracker } from './HabitTracker';
import { HabitChart } from './HabitChart';
import { HabitHeatmap } from './HabitHeatmap';
import { HabitList } from './HabitList';
import { HabitFormModal } from './HabitFormModal';

interface Props {
  initialHabits: Habit[];
  initialLogs: HabitLog[];
  userId: string;
}

/** Cuántos meses hacia delante deja navegar el tracker. */
const MAX_MONTHS_AHEAD = 12;

/**
 * Pantalla de Desarrollo personal.
 *
 * Escrituras (tabla de §5.5 en markdown/CLAUDE.md):
 * - Crear, editar, archivar, restaurar, eliminar y reordenar hábitos van por
 *   Server Action (reglas en HabitModel).
 * - Marcar un día va directo a Supabase con upsert sobre (habit_id, log_date)
 *   y actualización optimista; si falla, la celda vuelve a su valor y se avisa.
 *
 * Todas las métricas salen de lib/habits.ts. «Hoy» lo da `useLocalToday()`,
 * que es null durante el render de servidor (allí el día sería el de UTC).
 */
export function HabitsClient({ initialHabits, initialLogs, userId }: Props) {
  const todayMs = useLocalToday();
  const now = useMemo(() => (todayMs === null ? null : new Date(todayMs)), [todayMs]);
  const confirm = useConfirm();
  const supabase = useMemo(() => createClient(), []);

  const [habits, setHabits] = useState<Habit[]>(initialHabits);
  const [index, setIndex] = useState<LogIndex>(() => indexLogs(initialLogs));
  const indexRef = useRef(index);
  /** Escrituras en curso por celda: se encadenan para que lleguen en orden. */
  const queueRef = useRef(new Map<string, Promise<void>>());

  const [monthOffset, setMonthOffset] = useState(0);
  /** Cada «Hoy» lo sube para que el tracker vuelva a la columna del domingo. */
  const [anchorRequest, setAnchorRequest] = useState(0);
  const [form, setForm] = useState<{ open: boolean; habit: Habit | null }>({ open: false, habit: null });

  const sorted = useMemo(
    () => [...habits].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)),
    [habits]
  );
  const active = useMemo(() => sorted.filter((h) => !h.archived_at), [sorted]);
  const archived = useMemo(() => sorted.filter((h) => h.archived_at), [sorted]);

  const summary = useMemo(() => (now ? summarizeHabits(habits, index, now) : null), [habits, index, now]);

  // ── Registro de días ───────────────────────────────────────

  function applyValue(key: string, value: HabitDayValue | undefined) {
    const next = new Map(indexRef.current);
    if (value === undefined) next.delete(key);
    else next.set(key, value);
    indexRef.current = next;
    setIndex(next);
  }

  /** `value` puede ser `SKIPPED` (N/A): se guarda como value 0 y skipped true. */
  function setValue(habit: Habit, dayKey: string, value: HabitDayValue) {
    const parsed = upsertHabitLogSchema.safeParse({ habit_id: habit.id, log_date: dayKey, ...logRowOf(value) });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Valor inválido.');
      return;
    }

    const key = logKey(habit.id, dayKey);
    const previous = indexRef.current.get(key);
    applyValue(key, value);

    const queue = queueRef.current;
    const run = (queue.get(key) ?? Promise.resolve()).then(async () => {
      const { error } = await supabase
        .from('habit_logs')
        .upsert({ ...parsed.data, user_id: userId }, { onConflict: 'habit_id,log_date' });
      if (error) {
        // Solo se revierte si nadie ha vuelto a tocar la celda mientras tanto.
        if (indexRef.current.get(key) === value) applyValue(key, previous);
        toast.error('No se pudo guardar el registro. Inténtalo de nuevo.');
      }
    });
    queue.set(key, run);
    void run.finally(() => {
      if (queue.get(key) === run) queue.delete(key);
    });
  }

  // ── Gestión de hábitos ─────────────────────────────────────

  function upsertHabit(habit: Habit) {
    setHabits((prev) => {
      const exists = prev.some((h) => h.id === habit.id);
      return exists ? prev.map((h) => (h.id === habit.id ? habit : h)) : [...prev, habit];
    });
  }

  async function handleArchive(habit: Habit) {
    const result = await archiveHabitAction(habit.id);
    if (!result.ok) return void toast.error(result.error);
    upsertHabit(result.data);
    toast.success('Hábito archivado. Su historial se conserva.');
  }

  async function handleRestore(habit: Habit) {
    const result = await restoreHabitAction(habit.id);
    if (!result.ok) return void toast.error(result.error);
    upsertHabit(result.data);
    toast.success('Hábito restaurado');
  }

  async function handleDelete(habit: Habit) {
    const records = [...indexRef.current.keys()].filter((k) => k.startsWith(`${habit.id}|`)).length;
    const ok = await confirm({
      title: `¿Eliminar «${habit.name}»?`,
      message:
        records > 0
          ? `Se borrarán también sus ${records} ${records === 1 ? 'registro' : 'registros'}. Si quieres conservar el historial, archívalo en su lugar.`
          : 'Esta acción no se puede deshacer.',
    });
    if (!ok) return;

    const result = await deleteHabitAction(habit.id);
    if (!result.ok) return void toast.error(result.error);
    setHabits((prev) => prev.filter((h) => h.id !== habit.id));
    toast.success('Hábito eliminado');
  }

  async function handleReorder(orderedIds: string[]) {
    const previous = habits;
    const positions = new Map(orderedIds.map((id, i) => [id, i]));
    setHabits((prev) => prev.map((h) => (positions.has(h.id) ? { ...h, position: positions.get(h.id)! } : h)));

    const result = await reorderHabitsAction({ orderedIds });
    if (!result.ok) {
      setHabits(previous);
      toast.error(result.error);
    }
  }

  const formModal = form.open && (
    <HabitFormModal
      key={form.habit?.id ?? 'new'}
      open
      habit={form.habit}
      onClose={() => setForm({ open: false, habit: null })}
      onSaved={(habit) => {
        upsertHabit(habit);
        setForm({ open: false, habit: null });
      }}
    />
  );

  const newButton = (
    <button
      type="button"
      onClick={() => setForm({ open: true, habit: null })}
      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] rounded-lg hover:bg-[var(--color-primary-dark)] transition-colors"
    >
      <Plus size={16} />
      Nuevo hábito
    </button>
  );

  // ── Estado vacío ───────────────────────────────────────────

  if (habits.length === 0) {
    return (
      <>
        <section className="bg-[var(--color-surface)] rounded-xl p-8 shadow-[var(--shadow-card)] text-center max-w-xl mx-auto">
          <span className="mx-auto mb-4 w-12 h-12 rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)] flex items-center justify-center">
            <Sprout size={24} />
          </span>
          <h2 className="heading-section text-[var(--color-text)] mb-2">Empieza con un hábito</h2>
          <p className="text-sm text-[var(--color-text-soft)] mb-5">
            Registra cada día lo que quieres convertir en costumbre: algo de sí o no, como meditar, o con
            una meta, como 8 vasos de agua. Verás tu cumplimiento por día, semana, mes y año, y tus rachas.
          </p>
          {newButton}
        </section>
        {formModal}
      </>
    );
  }

  // ── Mes visible del tracker ────────────────────────────────

  if (!now) {
    return (
      <div className="space-y-6" aria-busy>
        <HabitMetricCards summary={null} />
        <div className="h-64 rounded-xl bg-[var(--color-surface)] shadow-[var(--shadow-card)]" />
      </div>
    );
  }

  // Meses de hábitos, no de calendario: el 28/12/2026 ya es enero de 2027
  // (HABIT_YEAR_STARTS en lib/habits.ts).
  const floorKey = trackerFloor(habits, now);
  const current = habitPeriodOf(now);
  const floor = habitPeriodOf(parseDayKey(floorKey));
  const minOffset = (floor.year - current.year) * 12 + (floor.month - current.month);
  const offset = Math.max(minOffset, Math.min(MAX_MONTHS_AHEAD, monthOffset));
  const view = new Date(current.year, current.month + offset, 1);
  // En el mes en curso la cuadrícula puede empezar en el domingo de la semana
  // actual, aunque caiga en el mes anterior (lib/habits.ts, trackerDays).
  const grid = trackerDays(view.getFullYear(), view.getMonth(), now);
  const viewStartKey = grid.days[0].key;
  const viewEndKey = localDayKey(habitMonthRange(view.getFullYear(), view.getMonth()).to);

  function goToToday() {
    setMonthOffset(0);
    setAnchorRequest((n) => n + 1);
  }

  // Archivados que aún tienen días evaluables en las columnas visibles (los
  // días antepuestos incluidos), para que se vea su historial en el mes en
  // que se archivaron.
  const rows = sorted.filter(
    (h) =>
      h.start_date <= viewEndKey &&
      (!h.archived_at || localDayKey(h.archived_at) > viewStartKey)
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-end">{newButton}</div>

      <HabitMetricCards summary={summary} />

      {rows.length > 0 ? (
        <HabitTracker
          rows={rows}
          allHabits={habits}
          index={index}
          now={now}
          year={view.getFullYear()}
          month={view.getMonth()}
          days={grid.days}
          anchorKey={grid.anchorKey}
          anchorRequest={anchorRequest}
          floorKey={floorKey}
          canGoBack={offset > minOffset}
          onPrevMonth={() => setMonthOffset(offset - 1)}
          onNextMonth={() => setMonthOffset(Math.min(MAX_MONTHS_AHEAD, offset + 1))}
          onToday={goToToday}
          onSetValue={setValue}
        />
      ) : (
        <section className="bg-[var(--color-surface)] rounded-xl p-5 shadow-[var(--shadow-card)] text-sm text-[var(--color-text-soft)]">
          Ningún hábito empieza en este mes.{' '}
          <button type="button" className="text-[var(--color-primary)] font-medium" onClick={goToToday}>
            Volver al mes actual
          </button>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <HabitChart habits={habits} index={index} now={now} />
        <HabitHeatmap habits={habits} index={index} floorKey={floorKey} now={now} />
      </div>

      <HabitList
        active={active}
        archived={archived}
        onEdit={(habit) => setForm({ open: true, habit })}
        onArchive={handleArchive}
        onRestore={handleRestore}
        onDelete={handleDelete}
        onReorder={handleReorder}
      />

      {formModal}
    </div>
  );
}
