/**
 * Estado del reloj guardado en `localStorage` (`studyhub_timer_state`):
 * valor por defecto, duración de cada tramo y normalización de lo que se lee.
 *
 * Funciones puras que reciben `now`, igual que lib/stats.ts, para poder
 * probarlas con fecha fija. `TimerProvider` las usa al cargar el estado y al
 * recibir el de otra pestaña.
 */
import type { PomodoroPhase, PomodoroSettings, TimerMode, TimerState } from './types';
import { MAX_DEEP_WORK_MINUTES, MIN_TIMER_MINUTES } from './models/SessionModel';

export const DEFAULT_DEEP_WORK_MINUTES = 25;

export const defaultTimerState: TimerState = {
  isRunning: false,
  isPaused: false,
  mode: 'simple',
  durationMinutes: DEFAULT_DEEP_WORK_MINUTES,
  categoryId: null,
  taskId: null,
  startedAt: null,
  pausedAt: null,
  totalPausedMs: 0,
  sessionId: null,
  phase: 'focus',
  cyclesDone: 0,
};

const TIMER_MODES: readonly TimerMode[] = ['simple', 'stopwatch', 'pomodoro'];
const PHASES: readonly PomodoroPhase[] = ['focus', 'break', 'long_break'];

/**
 * Minutos que dura el tramo en curso.
 *
 * En Pomodoro la duración no la fija el usuario en un slider sino la fase, así
 * que `durationMinutes` deja de ser la fuente de verdad y todo el reloj
 * —cuenta atrás, anillo y guardado— tiene que preguntar por aquí.
 */
export function phaseMinutes(s: TimerState, p: PomodoroSettings): number {
  if (s.mode !== 'pomodoro') return s.durationMinutes;
  if (s.phase === 'focus') return p.focusMinutes;
  return s.phase === 'long_break' ? p.longBreakMinutes : p.breakMinutes;
}

/** Duración de «Trabajo profundo» dentro de 10–45 y en pasos enteros. */
export function clampDeepWorkMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_DEEP_WORK_MINUTES;
  return Math.min(MAX_DEEP_WORK_MINUTES, Math.max(MIN_TIMER_MINUTES, Math.round(value)));
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/**
 * Convierte lo guardado (cualquier versión) en un `TimerState` válido de hoy.
 *
 * - Una duración fuera de 10–45 se ajusta (p. ej. 60 → 45), también con el
 *   reloj en marcha: la sesión termina al llegar a 45.
 * - El Pomodoro conserva su fase y los bloques de la tanda, también detenido
 *   entre un bloque y su descanso. Una fase desconocida vuelve a foco; un
 *   estado de una versión sin `phase` se trata como foco.
 * - Un modo desconocido queda en «Trabajo profundo» detenido, conservando
 *   tarea y categoría.
 */
export function normalizeTimerState(raw: unknown, now: number): TimerState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const base: TimerState = {
    ...defaultTimerState,
    durationMinutes: clampDeepWorkMinutes(s.durationMinutes),
    categoryId: str(s.categoryId),
    taskId: str(s.taskId),
  };

  const mode = s.mode;
  if (!TIMER_MODES.includes(mode as TimerMode)) return base;

  const withMode: TimerState = { ...base, mode: mode as TimerMode };
  if (mode === 'pomodoro') {
    withMode.phase = PHASES.includes(s.phase as PomodoroPhase) ? (s.phase as PomodoroPhase) : 'focus';
    withMode.cyclesDone = Math.max(0, Math.floor(num(s.cyclesDone) ?? 0));
  }

  const startedAt = num(s.startedAt);
  const isRunning = s.isRunning === true && startedAt !== null;
  if (!isRunning) return withMode;

  const isPaused = s.isPaused === true;
  return {
    ...withMode,
    isRunning: true,
    isPaused,
    startedAt,
    pausedAt: isPaused ? (num(s.pausedAt) ?? now) : null,
    totalPausedMs: Math.max(0, num(s.totalPausedMs) ?? 0),
    sessionId: str(s.sessionId),
  };
}
