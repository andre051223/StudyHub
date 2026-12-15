import { describe, expect, it } from 'vitest';
import {
  ACTIVE_BREAK_EXERCISES,
  breakSecondsLeft,
  clampBreakMinutes,
  parseActiveBreakPreference,
  pickExercise,
  shouldOfferActiveBreak,
} from './active-break';
import { MAX_DEEP_WORK_MINUTES } from './models/SessionModel';

describe('shouldOfferActiveBreak', () => {
  it('Trabajo profundo: solo con 45 minutos programados', () => {
    expect(shouldOfferActiveBreak('simple', 45, 0, 4, false)).toBe(true);
    expect(shouldOfferActiveBreak('simple', 44, 0, 4, false)).toBe(false);
    expect(shouldOfferActiveBreak('simple', 30, 0, 4, false)).toBe(false);
    // Si cambiara el máximo del modo, esta regla habría que revisarla.
    expect(MAX_DEEP_WORK_MINUTES).toBe(45);
  });

  it('Pomodoro: al cerrar la tanda de 4, no en el bloque 3', () => {
    expect(shouldOfferActiveBreak('pomodoro', 25, 3, 4, false)).toBe(false);
    expect(shouldOfferActiveBreak('pomodoro', 25, 4, 4, false)).toBe(true);
    expect(shouldOfferActiveBreak('pomodoro', 25, 5, 4, false)).toBe(false);
    expect(shouldOfferActiveBreak('pomodoro', 25, 8, 4, false)).toBe(true);
  });

  it('Pomodoro: con la tanda en 6, en el bloque 6 y no en el 4', () => {
    expect(shouldOfferActiveBreak('pomodoro', 25, 4, 6, false)).toBe(false);
    expect(shouldOfferActiveBreak('pomodoro', 25, 6, 6, false)).toBe(true);
  });

  it('Pomodoro: bloques de 45 minutos no cuentan como Trabajo profundo', () => {
    expect(shouldOfferActiveBreak('pomodoro', 45, 1, 4, false)).toBe(false);
  });

  it('cronómetro: nunca', () => {
    expect(shouldOfferActiveBreak('stopwatch', 45, 4, 4, false)).toBe(false);
  });

  it('final detectado tarde: nunca', () => {
    expect(shouldOfferActiveBreak('simple', 45, 0, 4, true)).toBe(false);
    expect(shouldOfferActiveBreak('pomodoro', 25, 4, 4, true)).toBe(false);
  });
});

describe('pickExercise', () => {
  it('nunca repite el anterior y puede elegir todos los demás', () => {
    for (const previous of ACTIVE_BREAK_EXERCISES) {
      const seen = new Set<string>();
      for (let r = 0; r < 1; r += 0.01) seen.add(pickExercise(previous.id, () => r).id);
      expect(seen.has(previous.id)).toBe(false);
      expect(seen.size).toBe(ACTIVE_BREAK_EXERCISES.length - 1);
    }
  });

  it('sin anterior, o con uno desconocido, vale cualquiera', () => {
    expect(pickExercise(null, () => 0)).toBe(ACTIVE_BREAK_EXERCISES[0]);
    expect(pickExercise('otro', () => 0.999999)).toBe(ACTIVE_BREAK_EXERCISES.at(-1));
  });

  it('los ejercicios tienen id único y texto completo', () => {
    expect(new Set(ACTIVE_BREAK_EXERCISES.map((e) => e.id)).size).toBe(ACTIVE_BREAK_EXERCISES.length);
    expect(ACTIVE_BREAK_EXERCISES.every((e) => e.title && e.instruction && e.icon)).toBe(true);
  });
});

describe('preferencia', () => {
  it('clampBreakMinutes: de 2 a 10, 5 por defecto', () => {
    expect([1, 2, 7.4, 10, 60].map(clampBreakMinutes)).toEqual([2, 2, 7, 10, 10]);
    expect([undefined, null, '7', NaN].map(clampBreakMinutes)).toEqual([5, 5, 5, 5]);
  });

  it('activada y con 5 minutos si no hay nada guardado o está corrupto', () => {
    for (const raw of [null, '', '{', '3', '[]']) {
      expect(parseActiveBreakPreference(raw)).toEqual({ enabled: true, minutes: 5 });
    }
  });

  it('lee lo guardado y corrige los minutos fuera de rango', () => {
    expect(parseActiveBreakPreference('{"enabled":false,"minutes":8}')).toEqual({ enabled: false, minutes: 8 });
    expect(parseActiveBreakPreference('{"minutes":99}')).toEqual({ enabled: true, minutes: 10 });
  });
});

describe('breakSecondsLeft', () => {
  it('cuenta por marcas de tiempo y no baja de cero', () => {
    expect(breakSecondsLeft(300_000, 0)).toBe(300);
    expect(breakSecondsLeft(300_000, 299_500)).toBe(1);
    expect(breakSecondsLeft(300_000, 300_000)).toBe(0);
    // La pestaña estuvo dormida: salta al valor real.
    expect(breakSecondsLeft(300_000, 900_000)).toBe(0);
  });
});
