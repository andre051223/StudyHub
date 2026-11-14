'use client';

import { useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Check, ChevronLeft, ChevronRight, Flame, Lock } from 'lucide-react';
import type { Habit } from '@/lib/types';
import { localDayKey } from '@/lib/stats';
import {
  completionOf,
  currentStreak,
  dailyCompletion,
  formatPercent,
  habitRangeCompletion,
  isEvaluableDay,
  logKey,
  monthDays,
  monthRange,
  parseDayKey,
  periodCompletion,
  WEEKDAY_LETTERS,
  type LogIndex,
} from '@/lib/habits';
import { cn } from '@/lib/utils';
import { formatHabitValue } from './habitIcons';
import { HabitIcon } from './HabitIcon';
import { HabitQuantityPopover } from './HabitQuantityPopover';

interface Props {
  /** Filas visibles en el mes (activos y archivados que aún cuentan). */
  rows: Habit[];
  /** Todos los hábitos, para la fila de totales diarios. */
  allHabits: Habit[];
  index: LogIndex;
  now: Date;
  year: number;
  month: number;
  floorKey: string;
  canGoBack: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSetValue: (habit: Habit, dayKey: string, value: number) => void;
}

interface PopoverState {
  habit: Habit;
  dayKey: string;
  anchor: DOMRect;
}

/**
 * Tracker mensual: una fila por hábito y una columna por día.
 *
 * Cada celda es un `button` (también las que no se pueden marcar, con
 * `aria-disabled`, para que la navegación con flechas no salte huecos). La
 * cuadrícula usa *roving tabindex*: solo una celda entra en el orden de
 * tabulación y las flechas mueven el foco dentro.
 */
export function HabitTracker({
  rows,
  allHabits,
  index,
  now,
  year,
  month,
  floorKey,
  canGoBack,
  onPrevMonth,
  onNextMonth,
  onSetValue,
}: Props) {
  const days = useMemo(() => monthDays(year, month), [year, month]);
  const range = useMemo(() => monthRange(new Date(year, month, 1)), [year, month]);
  const todayKey = localDayKey(now);
  const tableRef = useRef<HTMLTableElement>(null);
  const [popover, setPopover] = useState<PopoverState | null>(null);

  const todayCol = days.findIndex((d) => d.key === todayKey);
  const [active, setActive] = useState<{ row: number; col: number }>({
    row: 0,
    col: Math.max(0, todayCol),
  });
  // Si cambian el mes o las filas, la celda activa podría no existir.
  const activeRow = Math.min(active.row, Math.max(0, rows.length - 1));
  const activeCol = Math.min(active.col, days.length - 1);

  const monthLabel = format(new Date(year, month, 1), "LLLL 'de' yyyy", { locale: es });

  function focusCell(row: number, col: number) {
    const r = Math.max(0, Math.min(rows.length - 1, row));
    const c = Math.max(0, Math.min(days.length - 1, col));
    setActive({ row: r, col: c });
    tableRef.current?.querySelector<HTMLButtonElement>(`[data-cell="${r}:${c}"]`)?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent, row: number, col: number) {
    const moves: Record<string, [number, number]> = {
      ArrowRight: [row, col + 1],
      ArrowLeft: [row, col - 1],
      ArrowDown: [row + 1, col],
      ArrowUp: [row - 1, col],
      Home: [row, 0],
      End: [row, days.length - 1],
    };
    const target = moves[e.key];
    if (!target) return;
    e.preventDefault();
    focusCell(target[0], target[1]);
  }

  function handleActivate(habit: Habit, dayKey: string, el: HTMLElement) {
    if (habit.kind === 'boolean') {
      const current = index.get(logKey(habit.id, dayKey)) ?? 0;
      onSetValue(habit, dayKey, current >= 1 ? 0 : 1);
      return;
    }
    setPopover({ habit, dayKey, anchor: el.getBoundingClientRect() });
  }

  const monthTotal = periodCompletion(allHabits, index, range.from, range.to, now).ratio;

  return (
    <section className="bg-[var(--color-surface)] rounded-xl shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="heading-section text-[var(--color-text)] capitalize">{monthLabel}</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrevMonth}
            disabled={!canGoBack}
            aria-label="Mes anterior"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="Mes siguiente"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="overflow-auto max-h-[70vh] pb-3">
        <table ref={tableRef} role="grid" aria-label={`Tracker de hábitos de ${monthLabel}`} className="border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 top-0 z-30 bg-[var(--color-surface)] text-left px-5 py-2 text-eyebrow min-w-[180px] max-w-[220px]"
              >
                Hábito
              </th>
              {days.map((d) => {
                const isToday = d.key === todayKey;
                return (
                  <th
                    key={d.key}
                    scope="col"
                    className="sticky top-0 z-20 bg-[var(--color-surface)] px-0.5 py-1 font-normal"
                  >
                    <span
                      className={cn(
                        'flex flex-col items-center justify-center w-8 rounded-md py-0.5 leading-tight',
                        isToday ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-text-soft)]',
                        d.key < floorKey && 'opacity-40'
                      )}
                    >
                      <span className="text-[10px]">{WEEKDAY_LETTERS[d.weekday]}</span>
                      <span className="text-xs font-semibold tabular-nums">{d.day}</span>
                    </span>
                  </th>
                );
              })}
              <th scope="col" className="sticky top-0 z-20 bg-[var(--color-surface)] px-3 py-2 text-eyebrow text-right">
                Mes
              </th>
            </tr>
          </thead>

          <tbody>
            {rows.map((habit, r) => {
              const streak = currentStreak(habit, index, now);
              const archived = !!habit.archived_at;
              return (
                <tr key={habit.id}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-[var(--color-surface)] text-left px-5 py-1 font-normal border-t border-[var(--color-gray-border)]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-white"
                        style={{ backgroundColor: habit.color }}
                        aria-hidden
                      >
                        <HabitIcon name={habit.icon} size={15} />
                      </span>
                      <span className="min-w-0">
                        <span className={cn('block truncate text-[var(--color-text)]', archived && 'opacity-60')}>
                          {habit.name}
                        </span>
                        <span className="flex items-center gap-1 text-[11px] text-[var(--color-gray-mid)]">
                          {archived ? (
                            'Archivado'
                          ) : (
                            <>
                              <Flame size={11} className={streak > 0 ? 'text-orange-500' : ''} aria-hidden />
                              <span>
                                {streak} {streak === 1 ? 'día' : 'días'} de racha
                              </span>
                            </>
                          )}
                        </span>
                      </span>
                    </div>
                  </th>

                  {days.map((d, c) => {
                    const locked = d.key < floorKey;
                    const evaluable = !locked && isEvaluableDay(habit, d.key, now);
                    const value = index.get(logKey(habit.id, d.key));
                    const completion = completionOf(habit, value);
                    const done = completion >= 1;
                    const label = cellLabel(habit, d.date, value, evaluable, locked, d.key > todayKey);
                    const isActive = r === activeRow && c === activeCol;

                    return (
                      <td key={d.key} className="px-0.5 py-1 border-t border-[var(--color-gray-border)]">
                        <button
                          type="button"
                          data-cell={`${r}:${c}`}
                          tabIndex={isActive ? 0 : -1}
                          aria-label={label}
                          aria-disabled={!evaluable}
                          aria-pressed={habit.kind === 'boolean' && evaluable ? done : undefined}
                          aria-haspopup={habit.kind === 'quantity' && evaluable ? 'dialog' : undefined}
                          onFocus={() => setActive({ row: r, col: c })}
                          onKeyDown={(e) => handleKeyDown(e, r, c)}
                          onClick={(e) => evaluable && handleActivate(habit, d.key, e.currentTarget)}
                          className={cn(
                            'relative w-8 h-8 rounded-md overflow-hidden flex items-center justify-center transition-colors',
                            'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-primary)]',
                            evaluable
                              ? 'border border-[var(--color-gray-border)] hover:border-[var(--color-text-soft)] cursor-pointer'
                              : 'cursor-not-allowed',
                            locked && 'opacity-40 bg-[var(--color-gray-light)]',
                            !evaluable && !locked && 'opacity-60',
                            d.key === todayKey && evaluable && 'ring-1 ring-[var(--color-primary)]'
                          )}
                        >
                          {evaluable && completion > 0 && (
                            <span
                              aria-hidden
                              className="absolute inset-x-0 bottom-0"
                              style={{
                                height: `${Math.round(completion * 100)}%`,
                                backgroundColor: habit.color,
                                opacity: done ? 1 : 0.55,
                              }}
                            />
                          )}
                          {locked ? (
                            <Lock size={10} className="text-[var(--color-gray-mid)]" aria-hidden />
                          ) : done ? (
                            <Check size={15} className="relative text-white" strokeWidth={3} aria-hidden />
                          ) : !evaluable ? (
                            <span className="w-1 h-1 rounded-full bg-[var(--color-gray-border)]" aria-hidden />
                          ) : null}
                        </button>
                      </td>
                    );
                  })}

                  <td className="px-3 py-1 text-right tabular-nums text-[var(--color-text)] font-medium border-t border-[var(--color-gray-border)]">
                    {formatPercent(habitRangeCompletion(habit, index, range, now))}
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr>
              <th
                scope="row"
                className="sticky left-0 z-10 bg-[var(--color-surface)] text-left px-5 py-2 text-eyebrow border-t-2 border-[var(--color-gray-border)]"
              >
                Cumplimiento diario
              </th>
              {days.map((d) => {
                const ratio = d.key < floorKey ? null : dailyCompletion(allHabits, index, d.key, now);
                return (
                  <td
                    key={d.key}
                    className="px-0.5 py-2 text-center text-[10px] tabular-nums text-[var(--color-text-soft)] border-t-2 border-[var(--color-gray-border)]"
                  >
                    {ratio === null ? '' : Math.round(ratio * 100)}
                  </td>
                );
              })}
              <td className="px-3 py-2 text-right tabular-nums font-semibold text-[var(--color-primary)] border-t-2 border-[var(--color-gray-border)]">
                {formatPercent(monthTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {popover && (
        <HabitQuantityPopover
          habit={popover.habit}
          dayLabel={format(parseDayKey(popover.dayKey), "d 'de' LLLL", { locale: es })}
          anchor={popover.anchor}
          value={index.get(logKey(popover.habit.id, popover.dayKey)) ?? 0}
          onChange={(v) => onSetValue(popover.habit, popover.dayKey, v)}
          onClose={() => setPopover(null)}
        />
      )}
    </section>
  );
}

function cellLabel(
  habit: Habit,
  date: Date,
  value: number | undefined,
  evaluable: boolean,
  locked: boolean,
  future: boolean
): string {
  const day = format(date, "d 'de' LLLL", { locale: es });
  const base = `${habit.name}, ${day}`;
  if (locked) return `${base}: antes del inicio del tracker`;
  if (!evaluable) return `${base}: ${future ? 'día futuro' : 'no programado'}`;
  if (habit.kind === 'boolean') return `${base}: ${(value ?? 0) >= 1 ? 'cumplido' : 'sin marcar'}`;
  const unit = habit.unit ? ` ${habit.unit}` : '';
  return `${base}: ${formatHabitValue(value ?? 0)} de ${formatHabitValue(habit.target_value ?? 0)}${unit}`;
}
