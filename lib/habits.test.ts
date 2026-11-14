import { describe, it, expect } from 'vitest';
import {
  addDays,
  bestStreak,
  chartSeries,
  completionOf,
  currentStreak,
  dailyCompletion,
  dayKeysBetween,
  formatDelta,
  formatPercent,
  habitRangeCompletion,
  habitYearHeatmap,
  indexLogs,
  isEvaluableDay,
  monthDays,
  monthRange,
  parseDayKey,
  periodCompletion,
  summarizeHabits,
  trackerFloor,
  weekRange,
  type HabitLike,
  type HabitLogLike,
} from './habits';

// Los tests corren con TZ=America/Bogota (vitest.config.mts).
// Viernes 13/11/2026 a mediodía.
const NOW = new Date(2026, 10, 13, 12, 0);

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];

function habit(overrides: Partial<HabitLike> = {}): HabitLike {
  return {
    id: overrides.id ?? 'h1',
    kind: 'boolean',
    target_value: null,
    schedule_days: ALL_DAYS,
    start_date: '2026-11-01',
    archived_at: null,
    ...overrides,
  };
}

/** Un registro por cada día del rango con el mismo valor. */
function logsFor(habitId: string, from: string, to: string, value = 1): HabitLogLike[] {
  return dayKeysBetween(parseDayKey(from), parseDayKey(to)).map((log_date) => ({
    habit_id: habitId,
    log_date,
    value,
  }));
}

describe('isEvaluableDay', () => {
  const h = habit({ schedule_days: WEEKDAYS, start_date: '2026-11-02' });

  it('no cuenta los días anteriores al inicio', () => {
    expect(isEvaluableDay(h, '2026-10-30', NOW)).toBe(false);
  });

  it('no cuenta los días futuros', () => {
    expect(isEvaluableDay(h, '2026-11-16', NOW)).toBe(false);
  });

  it('no cuenta los días no programados', () => {
    expect(isEvaluableDay(h, '2026-11-07', NOW)).toBe(false); // sábado
    expect(isEvaluableDay(h, '2026-11-09', NOW)).toBe(true); // lunes
  });
});

describe('hábito con días libres', () => {
  // Lunes a viernes, cumplido todos los días laborables desde el 2/11.
  const h = habit({ schedule_days: WEEKDAYS, start_date: '2026-11-02' });
  const index = indexLogs(logsFor('h1', '2026-11-02', '2026-11-13').filter(
    (l) => WEEKDAYS.includes(parseDayKey(l.log_date).getDay())
  ));

  it('el fin de semana no penaliza el cumplimiento semanal', () => {
    const w = weekRange(NOW);
    expect(periodCompletion([h], index, w.from, w.to, NOW).ratio).toBe(1);
  });

  it('el fin de semana no rompe la racha', () => {
    expect(currentStreak(h, index, NOW)).toBe(10);
    expect(bestStreak(h, index, NOW)).toBe(10);
  });

  it('un día programado sin registro sí rompe la racha', () => {
    const gap = indexLogs(
      logsFor('h1', '2026-11-02', '2026-11-13').filter(
        (l) => WEEKDAYS.includes(parseDayKey(l.log_date).getDay()) && l.log_date !== '2026-11-10'
      )
    );
    expect(currentStreak(h, gap, NOW)).toBe(3); // 11, 12 y 13
    expect(bestStreak(h, gap, NOW)).toBe(6); // 2–9 (laborables)
  });
});

describe('hábito cuantitativo', () => {
  const water = habit({ id: 'agua', kind: 'quantity', target_value: 8 });

  it('cumple en proporción: 6 de 8 vasos = 75 %', () => {
    expect(completionOf(water, 6)).toBe(0.75);
  });

  it('no pasa del 100 % aunque se supere la meta', () => {
    expect(completionOf(water, 12)).toBe(1);
  });

  it('el parcial cuenta en el promedio diario pero no como cumplido en la racha', () => {
    const read = habit({ id: 'leer' });
    const index = indexLogs([
      { habit_id: 'agua', log_date: '2026-11-13', value: 6 },
      { habit_id: 'leer', log_date: '2026-11-13', value: 1 },
    ]);
    expect(dailyCompletion([water, read], index, '2026-11-13', NOW)).toBe((0.75 + 1) / 2);
    expect(currentStreak(water, index, NOW)).toBe(0);
  });

  it('un hábito sí/no con valor 0 no cuenta', () => {
    expect(completionOf(habit(), 0)).toBe(0);
  });
});

describe('hábito archivado a mitad de mes', () => {
  // Archivado el domingo 8/11 a las 21:00 en Colombia, que en UTC ya es el 9.
  const h = habit({ start_date: '2026-11-01', archived_at: '2026-11-09T02:00:00.000Z' });
  const index = indexLogs(logsFor('h1', '2026-11-01', '2026-11-07'));

  it('deja de ser evaluable desde el día local en que se archivó', () => {
    expect(isEvaluableDay(h, '2026-11-07', NOW)).toBe(true);
    expect(isEvaluableDay(h, '2026-11-08', NOW)).toBe(false);
  });

  it('los días posteriores no le bajan el porcentaje del mes', () => {
    expect(habitRangeCompletion(h, index, monthRange(NOW), NOW)).toBe(1);
  });

  it('su historial sigue contando para el mes junto a otro hábito activo', () => {
    const active = habit({ id: 'h2' });
    const both = indexLogs([...logsFor('h1', '2026-11-01', '2026-11-07'), ...logsFor('h2', '2026-11-01', '2026-11-13', 0)]);
    const m = monthRange(NOW);
    // h1: 7 días cumplidos. h2: 13 días evaluables sin cumplir.
    expect(periodCompletion([h, active], both, m.from, m.to, NOW)).toEqual({
      sum: 7,
      days: 20,
      ratio: 7 / 20,
    });
  });
});

describe('cambio de mes y de año', () => {
  const NEW_YEAR = new Date(2027, 0, 2, 9, 0); // sábado 2/1/2027
  const h = habit({ start_date: '2026-12-30' });
  const index = indexLogs(logsFor('h1', '2026-12-30', '2027-01-02'));

  it('la racha atraviesa el 31 de diciembre', () => {
    expect(currentStreak(h, index, NEW_YEAR)).toBe(4);
  });

  it('la semana de lunes a domingo cruza el año', () => {
    const w = weekRange(NEW_YEAR);
    expect(w.from).toEqual(new Date(2026, 11, 28));
    expect(w.to).toEqual(new Date(2027, 0, 3));
    expect(periodCompletion([h], index, w.from, w.to, NEW_YEAR).days).toBe(4);
  });

  it('el año y el mes en curso empiezan el 1 de enero y comparan con el anterior', () => {
    const s = summarizeHabits([h], index, NEW_YEAR);
    expect(s.year.current).toBe(1); // 1 y 2 de enero
    expect(s.year.previous).toBe(1); // 30 y 31 de diciembre
    expect(s.month.current).toBe(1);
    expect(s.month.previous).toBe(1);
  });

  it('monthRange devuelve el último día real del mes', () => {
    expect(monthRange(new Date(2026, 1, 10)).to).toEqual(new Date(2026, 1, 28));
    expect(monthDays(2026, 10)).toHaveLength(30);
  });
});

describe('regresión de las 19:30 en Colombia', () => {
  // A las 19:30 en Bogotá ya son las 00:30 del día siguiente en UTC.
  const EVENING = new Date(2026, 10, 13, 19, 30);
  const h = habit({ start_date: '2026-11-13' });
  const index = indexLogs([{ habit_id: 'h1', log_date: '2026-11-13', value: 1 }]);

  it('hoy sigue siendo el 13 y el 14 es futuro', () => {
    expect(isEvaluableDay(h, '2026-11-13', EVENING)).toBe(true);
    expect(isEvaluableDay(h, '2026-11-14', EVENING)).toBe(false);
  });

  it('el registro de hoy cuenta en «Hoy»', () => {
    expect(summarizeHabits([h], index, EVENING).today.current).toBe(1);
  });

  it('parseDayKey no desplaza la fecha al día anterior', () => {
    expect(parseDayKey('2026-11-13').getDate()).toBe(13);
  });
});

describe('summarizeHabits', () => {
  it('compara la semana en curso con la anterior completa', () => {
    const h = habit({ start_date: '2026-11-02' });
    // Semana pasada (2–8): 7 de 7. Esta semana (9–13): 2 de 5.
    const index = indexLogs([
      ...logsFor('h1', '2026-11-02', '2026-11-08'),
      ...logsFor('h1', '2026-11-12', '2026-11-13'),
    ]);
    const s = summarizeHabits([h], index, NOW);
    expect(s.week.previous).toBe(1);
    expect(s.week.current).toBeCloseTo(2 / 5);
    expect(s.week.delta).toBeCloseTo(2 / 5 - 1);
  });

  it('no compara cuando el periodo anterior no tenía nada que evaluar', () => {
    const h = habit({ start_date: '2026-11-13' });
    const s = summarizeHabits([h], indexLogs([]), NOW);
    expect(s.week.previous).toBeNull();
    expect(s.week.delta).toBeNull();
  });

  it('sin hábitos devuelve null, no 0', () => {
    expect(summarizeHabits([], indexLogs([]), NOW).today.current).toBeNull();
  });
});

describe('hoy sin marcar', () => {
  it('no rompe la racha porque el día aún no termina', () => {
    const h = habit({ start_date: '2026-11-10' });
    const index = indexLogs(logsFor('h1', '2026-11-10', '2026-11-12'));
    expect(currentStreak(h, index, NOW)).toBe(3);
  });
});

describe('trackerFloor', () => {
  it('es el start_date más antiguo, archivados incluidos', () => {
    expect(
      trackerFloor([{ start_date: '2026-11-13' }, { start_date: '2026-11-05' }], NOW)
    ).toBe('2026-11-05');
  });

  it('sin hábitos es hoy', () => {
    expect(trackerFloor([], NOW)).toBe('2026-11-13');
  });
});

describe('chartSeries y mapa de calor', () => {
  const h = habit({ start_date: '2026-11-09' });
  const index = indexLogs(logsFor('h1', '2026-11-09', '2026-11-11'));

  it('la vista mensual tiene un punto por día con el promedio de su semana', () => {
    const series = chartSeries([h], index, 'month', NOW);
    expect(series).toHaveLength(30);
    const day10 = series.find((p) => p.key === '2026-11-10');
    expect(day10?.value).toBe(1);
    expect(day10?.average).toBeCloseTo(3 / 5);
    expect(series.find((p) => p.key === '2026-11-20')?.value).toBeNull();
  });

  it('la vista anual tiene 12 meses', () => {
    expect(chartSeries([h], index, 'year', NOW)).toHaveLength(12);
  });

  it('el mapa de calor cubre el año y marca inactivos los días fuera de rango', () => {
    const weeks = habitYearHeatmap([h], index, '2026-11-09', NOW);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    const flat = weeks.flat();
    expect(flat.find((d) => d.key === '2026-11-10')?.value).toBe(1);
    expect(flat.find((d) => d.key === '2026-11-01')?.inactive).toBe(true);
    expect(flat.find((d) => d.key === '2026-12-01')?.inactive).toBe(true);
  });
});

describe('formato', () => {
  it('formatea porcentajes y diferencias', () => {
    expect(formatPercent(0.756)).toBe('76 %');
    expect(formatPercent(null)).toBe('—');
    expect(formatDelta(0.12)).toBe('+12 %');
    expect(formatDelta(-0.05)).toBe('−5 %');
  });

  it('addDays respeta el calendario local', () => {
    expect(addDays(new Date(2026, 10, 30), 1)).toEqual(new Date(2026, 11, 1));
  });
});
