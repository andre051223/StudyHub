import { describe, it, expect } from 'vitest';
import {
  clampDeepWorkMinutes,
  defaultTimerState,
  LEGACY_FOCUS_MAX_SECONDS,
  normalizeTimerState,
} from './timer';

// Sábado 28/11/2026, 10:00 hora local.
const NOW = new Date(2026, 10, 28, 10, 0).getTime();
const MIN = 60_000;

describe('clampDeepWorkMinutes', () => {
  it('ajusta al rango de Trabajo profundo (10–45)', () => {
    expect(clampDeepWorkMinutes(60)).toBe(45);
    expect(clampDeepWorkMinutes(120)).toBe(45);
    expect(clampDeepWorkMinutes(5)).toBe(10);
    expect(clampDeepWorkMinutes(30)).toBe(30);
  });

  it('un valor que no es número vuelve al valor por defecto', () => {
    expect(clampDeepWorkMinutes(undefined)).toBe(defaultTimerState.durationMinutes);
    expect(clampDeepWorkMinutes('40')).toBe(defaultTimerState.durationMinutes);
  });
});

describe('normalizeTimerState', () => {
  it('basura o nada da el estado por defecto', () => {
    expect(normalizeTimerState(null, NOW)).toEqual({ state: defaultTimerState, legacyBlock: null });
    expect(normalizeTimerState('x', NOW).state).toEqual(defaultTimerState);
  });

  it('descarta los campos del Pomodoro de versiones anteriores', () => {
    const { state } = normalizeTimerState({ mode: 'simple', durationMinutes: 30, phase: 'focus', cyclesDone: 2 }, NOW);
    expect(state).not.toHaveProperty('phase');
    expect(state).not.toHaveProperty('cyclesDone');
    expect(state.durationMinutes).toBe(30);
  });

  it('una duración guardada mayor a 45 queda en 45, también con el reloj en marcha', () => {
    const { state, legacyBlock } = normalizeTimerState(
      { mode: 'simple', durationMinutes: 90, isRunning: true, startedAt: NOW - 5 * MIN, sessionId: 'abc' },
      NOW
    );
    expect(state).toMatchObject({ mode: 'simple', durationMinutes: 45, isRunning: true, sessionId: 'abc' });
    expect(legacyBlock).toBeNull();
  });

  it('conserva un cronómetro en pausa tal cual', () => {
    const raw = {
      mode: 'stopwatch',
      isRunning: true,
      isPaused: true,
      startedAt: NOW - 20 * MIN,
      pausedAt: NOW - 5 * MIN,
      totalPausedMs: MIN,
      categoryId: 'cat',
      taskId: 'task',
      sessionId: 'sid',
    };
    expect(normalizeTimerState(raw, NOW).state).toEqual({
      ...defaultTimerState,
      ...raw,
    });
  });

  it('un Pomodoro detenido queda en Trabajo profundo detenido, con tarea y categoría', () => {
    const { state, legacyBlock } = normalizeTimerState(
      { mode: 'pomodoro', phase: 'break', cyclesDone: 1, isRunning: false, categoryId: 'cat', taskId: 't1', durationMinutes: 25 },
      NOW
    );
    expect(state).toEqual({ ...defaultTimerState, categoryId: 'cat', taskId: 't1', durationMinutes: 25 });
    expect(legacyBlock).toBeNull();
  });

  it('un descanso en marcha no se guarda: no es estudio', () => {
    const { state, legacyBlock } = normalizeTimerState(
      { mode: 'pomodoro', phase: 'long_break', isRunning: true, startedAt: NOW - 10 * MIN },
      NOW
    );
    expect(state.isRunning).toBe(false);
    expect(state.mode).toBe('simple');
    expect(legacyBlock).toBeNull();
  });

  it('un bloque de foco en marcha se devuelve para guardarlo, sin las pausas', () => {
    const startedAt = NOW - 20 * MIN;
    const { state, legacyBlock } = normalizeTimerState(
      {
        mode: 'pomodoro',
        phase: 'focus',
        isRunning: true,
        startedAt,
        totalPausedMs: 2 * MIN,
        sessionId: 'sid',
        categoryId: 'cat',
        taskId: null,
      },
      NOW
    );
    expect(state).toMatchObject({ mode: 'simple', isRunning: false, startedAt: null, categoryId: 'cat' });
    expect(legacyBlock).toEqual({
      sessionId: 'sid',
      categoryId: 'cat',
      taskId: null,
      startedAt,
      elapsedSeconds: 18 * 60,
      endAt: NOW,
    });
  });

  it('un bloque en pausa cuenta hasta la pausa', () => {
    const startedAt = NOW - 30 * MIN;
    const { legacyBlock } = normalizeTimerState(
      { mode: 'pomodoro', phase: 'focus', isRunning: true, isPaused: true, startedAt, pausedAt: startedAt + 12 * MIN },
      NOW
    );
    expect(legacyBlock?.elapsedSeconds).toBe(12 * 60);
  });

  it('un bloque olvidado durante horas se guarda con tope de 90 minutos', () => {
    const startedAt = NOW - 5 * 60 * MIN;
    const { legacyBlock } = normalizeTimerState(
      { mode: 'pomodoro', phase: 'focus', isRunning: true, startedAt },
      NOW
    );
    expect(legacyBlock?.elapsedSeconds).toBe(LEGACY_FOCUS_MAX_SECONDS);
    expect(legacyBlock?.endAt).toBe(startedAt + LEGACY_FOCUS_MAX_SECONDS * 1000);
  });

  it('un estado de una versión sin `phase` con Pomodoro en marcha se trata como foco', () => {
    const { legacyBlock } = normalizeTimerState(
      { mode: 'pomodoro', isRunning: true, startedAt: NOW - 3 * MIN },
      NOW
    );
    expect(legacyBlock?.elapsedSeconds).toBe(180);
  });

  it('un modo desconocido cae en Trabajo profundo detenido sin guardar nada', () => {
    const { state, legacyBlock } = normalizeTimerState(
      { mode: 'manual', isRunning: true, startedAt: NOW - MIN },
      NOW
    );
    expect(state).toEqual(defaultTimerState);
    expect(legacyBlock).toBeNull();
  });
});
