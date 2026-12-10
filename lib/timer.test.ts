import { describe, it, expect } from 'vitest';
import { DEFAULT_POMODORO, type TimerState } from './types';
import { clampDeepWorkMinutes, defaultTimerState, normalizeTimerState, phaseMinutes } from './timer';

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

describe('phaseMinutes', () => {
  const pomodoro = { ...DEFAULT_POMODORO, focusMinutes: 30, breakMinutes: 7, longBreakMinutes: 20 };
  const at = (over: Partial<TimerState>): TimerState => ({ ...defaultTimerState, ...over });

  it('fuera del Pomodoro manda la duración elegida', () => {
    expect(phaseMinutes(at({ mode: 'simple', durationMinutes: 40 }), pomodoro)).toBe(40);
  });

  it('en Pomodoro manda la fase', () => {
    expect(phaseMinutes(at({ mode: 'pomodoro', phase: 'focus' }), pomodoro)).toBe(30);
    expect(phaseMinutes(at({ mode: 'pomodoro', phase: 'break' }), pomodoro)).toBe(7);
    expect(phaseMinutes(at({ mode: 'pomodoro', phase: 'long_break' }), pomodoro)).toBe(20);
  });
});

describe('normalizeTimerState', () => {
  it('basura o nada da el estado por defecto', () => {
    expect(normalizeTimerState(null, NOW)).toEqual(defaultTimerState);
    expect(normalizeTimerState('x', NOW)).toEqual(defaultTimerState);
  });

  it('una duración guardada mayor a 45 queda en 45, también con el reloj en marcha', () => {
    const state = normalizeTimerState(
      { mode: 'simple', durationMinutes: 90, isRunning: true, startedAt: NOW - 5 * MIN, sessionId: 'abc' },
      NOW
    );
    expect(state).toMatchObject({ mode: 'simple', durationMinutes: 45, isRunning: true, sessionId: 'abc' });
  });

  it('fuera del Pomodoro la fase y los bloques vuelven a sus valores por defecto', () => {
    const state = normalizeTimerState({ mode: 'simple', phase: 'break', cyclesDone: 3 }, NOW);
    expect(state.phase).toBe('focus');
    expect(state.cyclesDone).toBe(0);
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
    expect(normalizeTimerState(raw, NOW)).toEqual({ ...defaultTimerState, ...raw });
  });

  it('un Pomodoro detenido a la espera del descanso conserva fase y bloques', () => {
    const state = normalizeTimerState(
      { mode: 'pomodoro', phase: 'break', cyclesDone: 1, isRunning: false, categoryId: 'cat', taskId: 't1' },
      NOW
    );
    expect(state).toEqual({
      ...defaultTimerState,
      mode: 'pomodoro',
      phase: 'break',
      cyclesDone: 1,
      categoryId: 'cat',
      taskId: 't1',
    });
  });

  it('un bloque de foco en marcha sigue en marcha', () => {
    const startedAt = NOW - 20 * MIN;
    const state = normalizeTimerState(
      { mode: 'pomodoro', phase: 'focus', cyclesDone: 2, isRunning: true, startedAt, totalPausedMs: 2 * MIN, sessionId: 'sid' },
      NOW
    );
    expect(state).toMatchObject({
      mode: 'pomodoro',
      phase: 'focus',
      cyclesDone: 2,
      isRunning: true,
      startedAt,
      totalPausedMs: 2 * MIN,
      sessionId: 'sid',
    });
  });

  it('una pausa sin instante guardado se fija en `now`', () => {
    const state = normalizeTimerState(
      { mode: 'pomodoro', phase: 'long_break', isRunning: true, isPaused: true, startedAt: NOW - 3 * MIN },
      NOW
    );
    expect(state.pausedAt).toBe(NOW);
    expect(state.phase).toBe('long_break');
  });

  it('una fase desconocida o ausente se trata como foco', () => {
    expect(normalizeTimerState({ mode: 'pomodoro', phase: 'siesta' }, NOW).phase).toBe('focus');
    expect(normalizeTimerState({ mode: 'pomodoro' }, NOW).phase).toBe('focus');
  });

  it('bloques negativos o no numéricos quedan en 0', () => {
    expect(normalizeTimerState({ mode: 'pomodoro', cyclesDone: -2 }, NOW).cyclesDone).toBe(0);
    expect(normalizeTimerState({ mode: 'pomodoro', cyclesDone: '3' }, NOW).cyclesDone).toBe(0);
  });

  it('un modo desconocido cae en Trabajo profundo detenido', () => {
    const state = normalizeTimerState({ mode: 'manual', isRunning: true, startedAt: NOW - MIN }, NOW);
    expect(state).toEqual(defaultTimerState);
  });
});
