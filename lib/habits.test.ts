import { describe, it, expect } from 'vitest';
import {
  addDays,
  bestStreak,
  chartSeries,
  completionOf,
  countsOnDay,
  currentStreak,
  dailyCompletion,
  dayKeysBetween,
  formatDelta,
  formatPercent,
  habitMonthRange,
  habitPeriodOf,
  habitRangeCompletion,
  habitYearRange,
  habitYearHeatmap,
  indexLogs,
  isEvaluableDay,
  logRowOf,
  monthDays,
  monthRange,
  parseDayKey,
  periodCompletion,
  SKIPPED,
  summarizeHabits,
  trackerDays,
  trackerFloor,
  weekRange,
  yearRange,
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

describe('días en N/A', () => {
  // Hábito diario desde el domingo 1/11; NOW es el viernes 13/11.
  const h = habit({ start_date: '2026-11-01' });
  const logs: HabitLogLike[] = [
    ...logsFor('h1', '2026-11-01', '2026-11-13'),
    { habit_id: 'h1', log_date: '2026-11-10', value: 0, skipped: true },
  ];
  // El último registro del día 10 pisa al cumplido: queda en N/A.
  const index = indexLogs(logs);

  it('indexLogs convierte skipped en SKIPPED y logRowOf lo devuelve a la fila', () => {
    expect(index.get('h1|2026-11-10')).toBe(SKIPPED);
    expect(logRowOf(SKIPPED)).toEqual({ value: 0, skipped: true });
    expect(logRowOf(1)).toEqual({ value: 1, skipped: false });
  });

  it('se puede marcar (para quitarlo) pero no cuenta', () => {
    expect(isEvaluableDay(h, '2026-11-10', NOW)).toBe(true);
    expect(countsOnDay(h, index, '2026-11-10', NOW)).toBe(false);
    expect(completionOf(h, SKIPPED)).toBe(0);
  });

  it('no rompe la racha ni suma a ella', () => {
    // 13 días, uno en N/A: 12 cumplidos seguidos.
    expect(currentStreak(h, index, NOW)).toBe(12);
    expect(bestStreak(h, index, NOW)).toBe(12);
  });

  it('queda fuera de los porcentajes', () => {
    const totals = periodCompletion([h], index, new Date(2026, 10, 1), NOW, NOW);
    expect(totals.days).toBe(12);
    expect(totals.ratio).toBe(1);
    expect(dailyCompletion([h], index, '2026-11-10', NOW)).toBeNull();
  });

  it('en el promedio diario solo cuentan los demás hábitos', () => {
    const other = habit({ id: 'h2' });
    const mixed = indexLogs([
      { habit_id: 'h1', log_date: '2026-11-12', value: 0, skipped: true },
      { habit_id: 'h2', log_date: '2026-11-12', value: 1 },
    ]);
    expect(dailyCompletion([h, other], mixed, '2026-11-12', NOW)).toBe(1);
  });

  it('un cuantitativo en N/A no cuenta como parcial', () => {
    const water = habit({ id: 'agua', kind: 'quantity', target_value: 8 });
    const wIndex = indexLogs([
      { habit_id: 'agua', log_date: '2026-11-12', value: 0, skipped: true },
      { habit_id: 'agua', log_date: '2026-11-13', value: 4 },
    ]);
    expect(periodCompletion([water], wIndex, new Date(2026, 10, 12), NOW, NOW)).toEqual({
      sum: 0.5,
      days: 1,
      ratio: 0.5,
    });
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
  // 2026 es un año normal (empieza el 1 de enero). El de 2027 tiene su propio bloque.
  const NEW_YEAR = new Date(2026, 0, 2, 9, 0); // viernes 2/1/2026
  const h = habit({ start_date: '2025-12-30' });
  const index = indexLogs(logsFor('h1', '2025-12-30', '2026-01-02'));

  it('la racha atraviesa el 31 de diciembre', () => {
    expect(currentStreak(h, index, NEW_YEAR)).toBe(4);
  });

  it('la semana de domingo a sábado cruza el año', () => {
    const w = weekRange(NEW_YEAR);
    expect(w.from).toEqual(new Date(2025, 11, 28));
    expect(w.to).toEqual(new Date(2026, 0, 3));
    // El sábado 3 aún es futuro.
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
    // Semana pasada (domingo 1 a sábado 7, evaluable desde el 2): 6 de 6.
    // Esta semana (domingo 8 a hoy, viernes 13): 2 de 6.
    const index = indexLogs([
      ...logsFor('h1', '2026-11-02', '2026-11-07'),
      ...logsFor('h1', '2026-11-12', '2026-11-13'),
    ]);
    const s = summarizeHabits([h], index, NOW);
    expect(s.week.previous).toBe(1);
    expect(s.week.current).toBeCloseTo(2 / 6);
    expect(s.week.delta).toBeCloseTo(2 / 6 - 1);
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

describe('semana de domingo a sábado', () => {
  it('el sábado 28/11/2026 la semana va del domingo 22 al sábado 28', () => {
    const w = weekRange(new Date(2026, 10, 28, 12, 0));
    expect(w.from).toEqual(new Date(2026, 10, 22));
    expect(w.to).toEqual(new Date(2026, 10, 28));
  });

  it('un domingo abre su propia semana', () => {
    const w = weekRange(new Date(2026, 11, 6, 8, 0));
    expect(w.from).toEqual(new Date(2026, 11, 6));
    expect(w.to).toEqual(new Date(2026, 11, 12));
  });
});

describe('trackerDays', () => {
  const keys = (now: Date) => {
    const grid = trackerDays(now.getFullYear(), now.getMonth(), now);
    return {
      grid,
      outside: grid.days.filter((d) => d.outside).map((d) => d.key),
    };
  };

  it('sábado 28/11/2026: sin días antepuestos, ancla en el domingo 22', () => {
    const { grid, outside } = keys(new Date(2026, 10, 28, 12, 0));
    expect(outside).toEqual([]);
    expect(grid.anchorKey).toBe('2026-11-22');
    expect(grid.days[0].key).toBe('2026-11-01');
    expect(grid.days).toHaveLength(30);
  });

  it('martes 01/12/2026: antepone el 29 y el 30 de noviembre, ancla en el 29', () => {
    const { grid, outside } = keys(new Date(2026, 11, 1, 12, 0));
    expect(outside).toEqual(['2026-11-29', '2026-11-30']);
    expect(grid.anchorKey).toBe('2026-11-29');
    // La primera columna es el domingo ancla y el mes sigue completo después.
    expect(grid.days[0]).toMatchObject({ key: '2026-11-29', day: 29, weekday: 0, outside: true });
    expect(grid.days[2]).toMatchObject({ key: '2026-12-01', day: 1, outside: false });
    // Diciembre de 2026 acaba el 27: del 28 en adelante es enero de 2027.
    expect(grid.days).toHaveLength(2 + 27);
  });

  it('domingo 06/12/2026: sin días antepuestos, ancla en el propio domingo', () => {
    const { grid, outside } = keys(new Date(2026, 11, 6, 9, 0));
    expect(outside).toEqual([]);
    expect(grid.anchorKey).toBe('2026-12-06');
  });

  it('lunes 02/11/2026: sin días antepuestos, ancla en el domingo 1', () => {
    const { grid, outside } = keys(new Date(2026, 10, 2, 9, 0));
    expect(outside).toEqual([]);
    expect(grid.anchorKey).toBe('2026-11-01');
  });

  it('a las 19:30 del sábado 5/12 en Colombia el ancla sigue siendo el domingo 29/11', () => {
    // En UTC ya sería domingo 6/12: la semana debe salir de la hora local.
    const { grid, outside } = keys(new Date(2026, 11, 5, 19, 30));
    expect(grid.anchorKey).toBe('2026-11-29');
    expect(outside).toEqual(['2026-11-29', '2026-11-30']);
  });

  it('en otros meses empieza en el día 1 y no tiene ancla', () => {
    const now = new Date(2026, 11, 1, 12, 0);
    const prev = trackerDays(2026, 10, now);
    expect(prev.anchorKey).toBeNull();
    expect(prev.days[0].key).toBe('2026-11-01');
    expect(prev.days.every((d) => !d.outside)).toBe(true);
    const next = trackerDays(2027, 0, now);
    expect(next.anchorKey).toBeNull();
    // Enero de 2027 empieza el 28/12/2026 (HABIT_YEAR_STARTS).
    expect(next.days[0].key).toBe('2026-12-28');
  });

  it('cruza un año normal: el 01/01/2026 (jueves) antepone del 28 al 31 de diciembre', () => {
    const now = new Date(2026, 0, 1, 12, 0);
    const grid = trackerDays(2026, 0, now);
    expect(grid.anchorKey).toBe('2025-12-28');
    expect(grid.days.filter((d) => d.outside).map((d) => d.key)).toEqual([
      '2025-12-28',
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
    ]);
  });
});

describe('borrón y cuenta nueva: 2027 empieza el lunes 28/12/2026', () => {
  const FRESH = new Date(2026, 11, 28, 12, 0); // lunes 28/12/2026
  const h = habit({ start_date: '2026-12-28' });
  const index = indexLogs(logsFor('h1', '2026-12-28', '2026-12-28'));

  it('del 28 al 31 de diciembre ya son enero de 2027', () => {
    expect(habitPeriodOf(new Date(2026, 11, 27, 23, 0))).toEqual({ year: 2026, month: 11 });
    expect(habitPeriodOf(FRESH)).toEqual({ year: 2027, month: 0 });
    expect(habitPeriodOf(new Date(2026, 11, 31, 19, 30))).toEqual({ year: 2027, month: 0 });
    expect(habitPeriodOf(new Date(2027, 0, 31))).toEqual({ year: 2027, month: 0 });
    expect(habitPeriodOf(new Date(2027, 1, 1))).toEqual({ year: 2027, month: 1 });
  });

  it('enero de 2027 va del 28/12/2026 al 31/01/2027 y diciembre de 2026 acaba el 27', () => {
    expect(monthRange(FRESH)).toEqual({ from: new Date(2026, 11, 28), to: new Date(2027, 0, 31) });
    expect(habitMonthRange(2026, 11)).toEqual({ from: new Date(2026, 11, 1), to: new Date(2026, 11, 27) });
    expect(habitMonthRange(2027, -1)).toEqual(habitMonthRange(2026, 11));
    expect(yearRange(FRESH)).toEqual({ from: new Date(2026, 11, 28), to: new Date(2027, 11, 31) });
    expect(habitYearRange(2026).to).toEqual(new Date(2026, 11, 27));
  });

  it('el tracker de enero incluye los 4 últimos días de diciembre y no antepone el domingo 27', () => {
    const grid = trackerDays(2027, 0, FRESH);
    expect(grid.days).toHaveLength(4 + 31);
    expect(grid.days[0]).toMatchObject({ key: '2026-12-28', day: 28, weekday: 1, outside: true });
    expect(grid.days.filter((d) => d.outside).map((d) => d.key)).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
    ]);
    expect(grid.days[4]).toMatchObject({ key: '2027-01-01', outside: false });
    expect(grid.anchorKey).toBe('2026-12-28');
    // El 01/01/2027 sigue igual: la semana empieza el domingo 27, que quedó cerrado.
    expect(trackerDays(2027, 0, new Date(2027, 0, 1, 12, 0)).anchorKey).toBe('2026-12-28');
  });

  it('diciembre de 2026 ya no es el mes en curso', () => {
    const dec = trackerDays(2026, 11, FRESH);
    expect(dec.anchorKey).toBeNull();
    expect(dec.days.at(-1)?.key).toBe('2026-12-27');
  });

  it('las tarjetas cuentan hoy en enero y en 2027, sin nada que comparar', () => {
    const s = summarizeHabits([h], index, FRESH);
    expect(s.today.current).toBe(1);
    expect(s.month.current).toBe(1);
    expect(s.month.previous).toBeNull();
    expect(s.year.current).toBe(1);
    expect(s.year.previous).toBeNull();
  });

  it('en febrero, el mes anterior incluye del 28 al 31 de diciembre', () => {
    const feb = new Date(2027, 1, 1, 12, 0);
    const all = indexLogs(logsFor('h1', '2026-12-28', '2027-01-31'));
    const s = summarizeHabits([h], all, feb);
    expect(s.month.previous).toBe(1);
    expect(periodCompletion([h], all, monthRange(new Date(2027, 0, 15)).from, new Date(2027, 0, 31), feb).days).toBe(35);
  });

  it('«Esta semana» empieza el lunes 28 y no arrastra el domingo 27', () => {
    expect(weekRange(FRESH)).toEqual({ from: new Date(2026, 11, 28), to: new Date(2027, 0, 2) });
    // El domingo 27 cierra 2026 en su propia semana de un día.
    expect(weekRange(new Date(2026, 11, 27, 12, 0))).toEqual({
      from: new Date(2026, 11, 27),
      to: new Date(2026, 11, 27),
    });
    expect(weekRange(new Date(2027, 0, 3, 12, 0)).from).toEqual(new Date(2027, 0, 3));
  });

  it('con hábitos que empezaron antes del borrón, hoy cumplido = semana al 100 %', () => {
    // Captura del 28/12/2026: dos hábitos cumplidos, uno en N/A, el domingo
    // 27 sin registros. Antes salía 40 % (2 de 5) por contar el domingo.
    const old = [habit({ id: 'a', start_date: '2026-11-01' }), habit({ id: 'b', start_date: '2026-11-01' }), habit({ id: 'c', start_date: '2026-11-01' })];
    const logs = indexLogs([
      { habit_id: 'a', log_date: '2026-12-28', value: 1 },
      { habit_id: 'b', log_date: '2026-12-28', value: 1 },
      { habit_id: 'c', log_date: '2026-12-28', value: 0, skipped: true },
    ]);
    const s = summarizeHabits(old, logs, FRESH);
    expect(s.today.current).toBe(1);
    expect(s.week.current).toBe(1);
    expect(s.week.previous).toBe(0); // solo el domingo 27, sin registros
    const series = chartSeries(old, logs, 'week', FRESH);
    expect(series[0]).toMatchObject({ key: '2026-12-28', value: 1, average: 1 });
  });

  it('la gráfica y el mapa de calor son de 2027', () => {
    const year = chartSeries([h], index, 'year', FRESH);
    expect(year[0]).toMatchObject({ key: '2027-01', value: 1 });
    const month = chartSeries([h], index, 'month', FRESH);
    expect(month[0].key).toBe('2026-12-28');
    expect(month).toHaveLength(35);
    const flat = habitYearHeatmap([h], index, '2026-12-28', FRESH).flat();
    expect(flat[0].key).toBe('2026-12-27');
    expect(flat[0].inactive).toBe(true);
    expect(flat.find((d) => d.key === '2026-12-28')?.value).toBe(1);
    expect(flat.at(-1)?.key).toBe('2028-01-01');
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
