/**
 * Estado del reloj guardado en `localStorage` (`studyhub_timer_state`):
 * valor por defecto y normalización de lo que se lee.
 *
 * Funciones puras que reciben `now`, igual que lib/stats.ts, para poder
 * probarlas con fecha fija. `TimerProvider` las usa al cargar el estado y al
 * recibir el de otra pestaña.
 */
import type { TimerMode, TimerState } from './types';
import {
  MAX_DEEP_WORK_MINUTES,
  MAX_POMODORO_FOCUS_MINUTES,
  MIN_TIMER_MINUTES,
} from './models/SessionModel';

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
};

/** Tope del tiempo que se recupera de un bloque de Pomodoro en curso (su máximo histórico). */
export const LEGACY_FOCUS_MAX_SECONDS = MAX_POMODORO_FOCUS_MINUTES * 60;

/** Nota con la que se guarda el bloque recuperado, para que se distinga en el historial. */
export const LEGACY_FOCUS_NOTE = 'Bloque de Pomodoro interrumpido por la actualización';

/**
 * Bloque de foco del Pomodoro que estaba en marcha cuando se retiró el modo.
 * Es tiempo realmente estudiado, así que se guarda como sesión de cronómetro
 * (`stopwatch`): no se puede crear una sesión `pomodoro` nueva y la duración
 * planeada del bloque no está en el estado guardado.
 */
export interface LegacyFocusBlock {
  sessionId: string | null;
  categoryId: string | null;
  taskId: string | null;
  startedAt: number;
  /** Tiempo estudiado, sin pausas y con tope en `LEGACY_FOCUS_MAX_SECONDS`. */
  elapsedSeconds: number;
  /** Fin real del tiempo contado. */
  endAt: number;
}

export interface NormalizedTimer {
  state: TimerState;
  legacyBlock: LegacyFocusBlock | null;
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
 * - Campos de versiones anteriores (`phase`, `cyclesDone`) se descartan.
 * - Una duración fuera de 10–45 se ajusta (p. ej. 60 → 45), también con el
 *   reloj en marcha: la sesión termina al llegar a 45.
 * - `mode: 'pomodoro'` (o cualquier modo desconocido) queda en «Trabajo
 *   profundo» detenido, conservando tarea y categoría. Si había un bloque de
 *   foco en marcha se devuelve en `legacyBlock` para guardarlo antes; un
 *   descanso no se guarda, porque no es estudio.
 */
export function normalizeTimerState(raw: unknown, now: number): NormalizedTimer {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const base: TimerState = {
    ...defaultTimerState,
    durationMinutes: clampDeepWorkMinutes(s.durationMinutes),
    categoryId: str(s.categoryId),
    taskId: str(s.taskId),
  };

  const mode = s.mode;
  if (mode === 'simple' || mode === 'stopwatch') {
    const startedAt = num(s.startedAt);
    const isRunning = s.isRunning === true && startedAt !== null;
    if (!isRunning) return { state: { ...base, mode: mode as TimerMode }, legacyBlock: null };

    const isPaused = s.isPaused === true;
    return {
      state: {
        ...base,
        mode: mode as TimerMode,
        isRunning: true,
        isPaused,
        startedAt,
        pausedAt: isPaused ? (num(s.pausedAt) ?? now) : null,
        totalPausedMs: Math.max(0, num(s.totalPausedMs) ?? 0),
        sessionId: str(s.sessionId),
      },
      legacyBlock: null,
    };
  }

  // Pomodoro (retirado) o un modo que no se reconoce.
  const idle: TimerState = { ...base, mode: 'simple' };
  const startedAt = num(s.startedAt);
  const inFocus = s.phase === undefined || s.phase === 'focus';
  if (mode !== 'pomodoro' || s.isRunning !== true || startedAt === null || !inFocus) {
    return { state: idle, legacyBlock: null };
  }

  const pausedMs = Math.max(0, num(s.totalPausedMs) ?? 0);
  const until = s.isPaused === true ? (num(s.pausedAt) ?? now) : now;
  const elapsedSeconds = Math.min(
    LEGACY_FOCUS_MAX_SECONDS,
    Math.max(0, Math.floor((until - startedAt - pausedMs) / 1000))
  );
  if (elapsedSeconds === 0) return { state: idle, legacyBlock: null };

  return {
    state: idle,
    legacyBlock: {
      sessionId: str(s.sessionId),
      categoryId: idle.categoryId,
      taskId: idle.taskId,
      startedAt,
      elapsedSeconds,
      endAt: startedAt + pausedMs + elapsedSeconds * 1000,
    },
  };
}
