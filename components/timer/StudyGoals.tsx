'use client';

import { useState, useMemo } from 'react';
import { Flame, Target, CheckCircle2, Edit2, Timer } from 'lucide-react';
import type { PomodoroSettings } from '@/lib/types';
import { StudyGoalsForm } from './StudyGoalsForm';
import { PomodoroSettingsForm } from './PomodoroSettingsForm';
import {
  onlyCompleted,
  minutesOnDay,
  minutesSinceWeekStart,
  currentStreak,
  type StatsSession,
} from '@/lib/stats';

interface Props {
  sessions: StatsSession[];
  dailyGoal: number;
  weeklyGoal: number;
  /** Ajustes del ciclo Pomodoro; los edita esta pestaña y los usa el reloj. */
  pomodoro: PomodoroSettings;
  onPomodoroChange: (settings: PomodoroSettings) => void;
}

/**
 * Pestaña «Metas» de /timer: racha, progreso de las metas diaria y semanal y
 * ciclo Pomodoro. Las metas y el Pomodoro también se editan en Configuración,
 * con los mismos formularios (`StudyGoalsForm`, `PomodoroSettingsForm`).
 */
export function StudyGoals({
  sessions,
  dailyGoal: initialDaily,
  weeklyGoal: initialWeekly,
  pomodoro,
  onPomodoroChange,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [editingPomodoro, setEditingPomodoro] = useState(false);
  const [dailyGoal, setDailyGoal] = useState(initialDaily);
  const [weeklyGoal, setWeeklyGoal] = useState(initialWeekly);

  const stats = useMemo(() => {
    const now = new Date();
    const completed = onlyCompleted(sessions);

    return {
      todayMinutes: minutesOnDay(completed, now),
      // La meta semanal se compara contra la semana natural (de domingo a
      // sábado), no contra los últimos 7 días: es lo que espera quien se fija
      // una meta.
      weekMinutes: minutesSinceWeekStart(completed, now),
      streak: currentStreak(completed, now),
    };
  }, [sessions]);

  const dailyPct = Math.min(100, Math.round((stats.todayMinutes / dailyGoal) * 100));
  const weeklyPct = Math.min(100, Math.round((stats.weekMinutes / weeklyGoal) * 100));

  return (
    <div className="space-y-5">
      {/* Streak banner */}
      <div className="flex items-center gap-3 bg-[var(--color-gray-light)] rounded-xl p-4">
        <div className="w-10 h-10 rounded-full bg-orange-100 dark:bg-orange-500/15 flex items-center justify-center flex-shrink-0">
          <Flame size={20} className="text-orange-500 dark:text-orange-400" />
        </div>
        <div>
          <p className="text-sm font-medium text-[var(--color-text)]">Racha actual</p>
          <p className="text-2xl font-bold text-orange-500 dark:text-orange-400">
            {stats.streak} {stats.streak === 1 ? 'día' : 'días'}
          </p>
        </div>
        {stats.streak >= 7 && (
          <div className="ml-auto">
            <CheckCircle2 size={24} className="text-[var(--color-primary)]" />
          </div>
        )}
      </div>

      {/* Daily goal */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target size={15} className="text-[var(--color-primary)]" />
            <span className="text-sm font-medium text-[var(--color-text)]">Meta diaria</span>
          </div>
          <span className="text-sm text-[var(--color-text-soft)]">
            {stats.todayMinutes} / {dailyGoal} min
          </span>
        </div>
        <div className="h-2.5 bg-[var(--color-gray-border)] rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${dailyPct}%`,
              background: 'var(--color-primary)',
            }}
          />
        </div>
        <p className="flex items-center justify-end gap-1.5 text-xs text-[var(--color-gray-mid)]">
          {dailyPct >= 100 && <CheckCircle2 size={12} className="text-[var(--color-primary)]" aria-hidden />}
          {dailyPct >= 100 ? '¡Meta cumplida!' : `${dailyPct}% completado`}
        </p>
      </div>

      {/* Weekly goal */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target size={15} className="text-[var(--color-primary)]" />
            <span className="text-sm font-medium text-[var(--color-text)]">Meta semanal</span>
          </div>
          <span className="text-sm text-[var(--color-text-soft)]">
            {stats.weekMinutes} / {weeklyGoal} min
          </span>
        </div>
        <div className="h-2.5 bg-[var(--color-gray-border)] rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${weeklyPct}%`,
              background: 'var(--color-primary)',
            }}
          />
        </div>
        <p className="flex items-center justify-end gap-1.5 text-xs text-[var(--color-gray-mid)]">
          {weeklyPct >= 100 && <CheckCircle2 size={12} className="text-[var(--color-primary)]" aria-hidden />}
          {weeklyPct >= 100 ? '¡Meta cumplida!' : `${weeklyPct}% completado`}
        </p>
      </div>

      {/* Ciclo Pomodoro (migración 009). */}
      <div className="border-t border-[var(--color-gray-border)] pt-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Timer size={15} className="text-[var(--color-primary)]" />
            <span className="text-sm font-medium text-[var(--color-text)]">Ciclo Pomodoro</span>
          </div>
          {!editingPomodoro && (
            <button
              onClick={() => setEditingPomodoro(true)}
              className="flex items-center gap-1.5 text-sm text-[var(--color-text-soft)] hover:text-[var(--color-primary)] transition-colors"
            >
              <Edit2 size={14} />
              Ajustar
            </button>
          )}
        </div>

        {editingPomodoro ? (
          <div className="border border-[var(--color-gray-border)] rounded-xl p-4">
            {/* Mismo formulario que Configuración › Pomodoro. */}
            <PomodoroSettingsForm
              value={pomodoro}
              idPrefix="timer-pomodoro"
              onSaved={(settings) => {
                onPomodoroChange(settings);
                setEditingPomodoro(false);
              }}
              onCancel={() => setEditingPomodoro(false)}
            />
          </div>
        ) : (
          <p className="text-sm text-[var(--color-text-soft)]">
            {pomodoro.focusMinutes} min de foco · {pomodoro.breakMinutes} min de descanso ·
            descanso largo de {pomodoro.longBreakMinutes} min cada{' '}
            {pomodoro.cyclesBeforeLongBreak} bloques.
          </p>
        )}
      </div>

      {/* Edit goals */}
      {editing ? (
        <div className="border border-[var(--color-gray-border)] rounded-xl p-4 space-y-3">
          <p className="text-sm font-medium text-[var(--color-text)]">Editar metas</p>
          {/* Mismo formulario que Configuración › Metas de estudio. */}
          <StudyGoalsForm
            dailyGoal={dailyGoal}
            weeklyGoal={weeklyGoal}
            idPrefix="timer-goals"
            onSaved={(goals) => {
              setDailyGoal(goals.daily_goal_minutes);
              setWeeklyGoal(goals.weekly_goal_minutes);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <button
          onClick={() => setEditing(true)}
          className="flex items-center gap-1.5 text-sm text-[var(--color-text-soft)] hover:text-[var(--color-primary)] transition-colors"
        >
          <Edit2 size={14} />
          Editar metas
        </button>
      )}
    </div>
  );
}
