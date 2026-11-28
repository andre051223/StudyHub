/**
 * Métricas de hábitos: ÚNICA fuente de verdad, igual que lib/stats.ts para el
 * estudio. Ninguna pantalla calcula cumplimientos ni rachas por su cuenta.
 *
 * Reglas que este módulo hace cumplir:
 *
 * - **Día evaluable** de un hábito: está en `schedule_days`, es ≥
 *   `start_date`, es ≤ hoy (local) y es anterior al día en que se archivó.
 *   Los días futuros y los no programados no cuentan, ni a favor ni en contra.
 * - **Cumplimiento de un día:** `boolean` → 1 si `value = 1`, si no 0.
 *   `quantity` → `min(value / target_value, 1)`, así que 6 de 8 vasos = 0,75.
 *   «Cumplido» significa llegar a 1.
 * - **Días como claves locales** `YYYY-MM-DD` con `localDayKey()`. Una clave
 *   se convierte en fecha con `parseDayKey()`, nunca con `new Date(clave)`:
 *   esa forma la interpreta como medianoche UTC, que en Colombia es el día
 *   anterior a las 19:00.
 *
 * Todas las funciones son puras y reciben `now`, así que se prueban con fecha
 * fija. Los porcentajes se devuelven como fracción 0–1; `null` significa «no
 * hay nada que evaluar», que no es lo mismo que 0.
 */
import type { Habit, HabitLog } from './types';
import {
  localDayKey,
  startOfLocalDay,
  startOfLocalWeek,
  startOfLocalMonth,
  startOfLocalYear,
} from './stats';

export type HabitLike = Pick<
  Habit,
  'id' | 'kind' | 'target_value' | 'schedule_days' | 'start_date' | 'archived_at'
>;
export type HabitLogLike = Pick<HabitLog, 'habit_id' | 'log_date' | 'value'>;

/** Valor registrado por hábito y día: clave `habitId|YYYY-MM-DD`. */
export type LogIndex = Map<string, number>;

// ─────────────────────────────────────────────────────────────
// Días de calendario
// ─────────────────────────────────────────────────────────────

/** `YYYY-MM-DD` → medianoche local de ese día. */
export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Suma días de calendario en hora local (respeta los cambios de horario). */
export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Claves de cada día entre `from` y `to`, ambos incluidos. */
export function dayKeysBetween(from: Date, to: Date): string[] {
  const keys: string[] = [];
  const end = localDayKey(to);
  for (let d = startOfLocalDay(from); localDayKey(d) <= end; d = addDays(d, 1)) {
    keys.push(localDayKey(d));
  }
  return keys;
}

export function logKey(habitId: string, dayKey: string): string {
  return `${habitId}|${dayKey}`;
}

export function indexLogs(logs: HabitLogLike[]): LogIndex {
  const index: LogIndex = new Map();
  for (const log of logs) index.set(logKey(log.habit_id, log.log_date), Number(log.value));
  return index;
}

// ─────────────────────────────────────────────────────────────
// Cumplimiento
// ─────────────────────────────────────────────────────────────

export function isEvaluableDay(habit: HabitLike, dayKey: string, now: Date): boolean {
  if (dayKey > localDayKey(now)) return false;
  if (dayKey < habit.start_date) return false;
  // `archived_at` es un instante; se compara por su día local. El día en que
  // se archiva ya no cuenta: el usuario lo retiró ese día.
  if (habit.archived_at && dayKey >= localDayKey(habit.archived_at)) return false;
  return habit.schedule_days.includes(parseDayKey(dayKey).getDay());
}

/** Cumplimiento 0–1 de un valor registrado. Sin registro = 0. */
export function completionOf(habit: Pick<HabitLike, 'kind' | 'target_value'>, value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return 0;
  if (habit.kind === 'boolean') return value >= 1 ? 1 : 0;
  const target = habit.target_value ?? 0;
  if (target <= 0) return 0;
  return Math.min(value / target, 1);
}

export function dayCompletion(habit: HabitLike, index: LogIndex, dayKey: string): number {
  return completionOf(habit, index.get(logKey(habit.id, dayKey)));
}

export function isDayCompleted(habit: HabitLike, index: LogIndex, dayKey: string): boolean {
  return dayCompletion(habit, index, dayKey) >= 1;
}

/** Promedio de los hábitos evaluables ese día; null si no hay ninguno. */
export function dailyCompletion(
  habits: HabitLike[],
  index: LogIndex,
  dayKey: string,
  now: Date
): number | null {
  let sum = 0;
  let count = 0;
  for (const habit of habits) {
    if (!isEvaluableDay(habit, dayKey, now)) continue;
    sum += dayCompletion(habit, index, dayKey);
    count += 1;
  }
  return count === 0 ? null : sum / count;
}

export interface PeriodTotals {
  /** Suma de cumplimientos de los días evaluables. */
  sum: number;
  /** Número de pares (hábito, día) evaluables. */
  days: number;
  /** sum ÷ days; null si no hubo nada que evaluar. */
  ratio: number | null;
}

/** Suma de cumplimientos ÷ días evaluables entre `from` y `to` (incluidos). */
export function periodCompletion(
  habits: HabitLike[],
  index: LogIndex,
  from: Date,
  to: Date,
  now: Date
): PeriodTotals {
  let sum = 0;
  let days = 0;
  for (const key of dayKeysBetween(from, to)) {
    for (const habit of habits) {
      if (!isEvaluableDay(habit, key, now)) continue;
      sum += dayCompletion(habit, index, key);
      days += 1;
    }
  }
  return { sum, days, ratio: days === 0 ? null : sum / days };
}

// ─────────────────────────────────────────────────────────────
// Periodos y comparación con el anterior
// ─────────────────────────────────────────────────────────────

export interface DateRange {
  from: Date;
  to: Date;
}

/** Semana de domingo a sábado que contiene `now`. */
export function weekRange(now: Date): DateRange {
  const from = startOfLocalWeek(now);
  return { from, to: addDays(from, 6) };
}

export function monthRange(now: Date): DateRange {
  const from = startOfLocalMonth(now);
  return { from, to: new Date(from.getFullYear(), from.getMonth() + 1, 0) };
}

export function yearRange(now: Date): DateRange {
  const from = startOfLocalYear(now);
  return { from, to: new Date(from.getFullYear(), 11, 31) };
}

export interface PeriodSummary {
  current: number | null;
  previous: number | null;
  /** Diferencia en puntos porcentuales (fracción); null si falta alguno. */
  delta: number | null;
}

function compare(current: number | null, previous: number | null): PeriodSummary {
  return {
    current,
    previous,
    delta: current === null || previous === null ? null : current - previous,
  };
}

export interface HabitSummary {
  today: PeriodSummary;
  week: PeriodSummary;
  month: PeriodSummary;
  year: PeriodSummary;
}

/**
 * Las cuatro tarjetas: hoy (frente a ayer), esta semana, este mes y este año
 * (frente al periodo anterior completo). Los periodos en curso solo cuentan
 * hasta hoy, porque los días futuros no son evaluables.
 */
export function summarizeHabits(habits: HabitLike[], index: LogIndex, now: Date): HabitSummary {
  const todayKey = localDayKey(now);
  const yesterdayKey = localDayKey(addDays(startOfLocalDay(now), -1));

  const week = weekRange(now);
  const prevWeekFrom = addDays(week.from, -7);

  const month = monthRange(now);
  const prevMonth = monthRange(new Date(month.from.getFullYear(), month.from.getMonth() - 1, 1));

  const year = yearRange(now);
  const prevYear = yearRange(new Date(year.from.getFullYear() - 1, 0, 1));

  const ratio = (r: DateRange) => periodCompletion(habits, index, r.from, r.to, now).ratio;

  return {
    today: compare(
      dailyCompletion(habits, index, todayKey, now),
      dailyCompletion(habits, index, yesterdayKey, now)
    ),
    week: compare(ratio(week), ratio({ from: prevWeekFrom, to: addDays(prevWeekFrom, 6) })),
    month: compare(ratio(month), ratio(prevMonth)),
    year: compare(ratio(year), ratio(prevYear)),
  };
}

/** Porcentaje de un solo hábito en un rango (columna final del tracker). */
export function habitRangeCompletion(
  habit: HabitLike,
  index: LogIndex,
  range: DateRange,
  now: Date
): number | null {
  return periodCompletion([habit], index, range.from, range.to, now).ratio;
}

// ─────────────────────────────────────────────────────────────
// Rachas
// ─────────────────────────────────────────────────────────────

/**
 * Días evaluables cumplidos seguidos hasta hoy. Un día no programado no rompe
 * la racha (simplemente no cuenta). Hoy, si aún no está cumplido, tampoco la
 * rompe: el día no ha terminado.
 */
export function currentStreak(habit: HabitLike, index: LogIndex, now: Date): number {
  let streak = 0;
  const todayKey = localDayKey(now);
  for (let d = startOfLocalDay(now); ; d = addDays(d, -1)) {
    const key = localDayKey(d);
    if (key < habit.start_date) break;
    if (!isEvaluableDay(habit, key, now)) continue;
    if (isDayCompleted(habit, index, key)) streak += 1;
    else if (key !== todayKey) break;
  }
  return streak;
}

/** La racha más larga desde el inicio del hábito. */
export function bestStreak(habit: HabitLike, index: LogIndex, now: Date): number {
  let best = 0;
  let run = 0;
  const todayKey = localDayKey(now);
  for (const key of dayKeysBetween(parseDayKey(habit.start_date), now)) {
    if (!isEvaluableDay(habit, key, now)) continue;
    if (isDayCompleted(habit, index, key)) {
      run += 1;
      best = Math.max(best, run);
    } else if (key !== todayKey) {
      run = 0;
    }
  }
  return best;
}

// ─────────────────────────────────────────────────────────────
// Tracker mensual
// ─────────────────────────────────────────────────────────────

/**
 * Primer día que el tracker deja ver: el `start_date` más antiguo de todos
 * los hábitos (archivados incluidos). Sin hábitos, hoy.
 */
export function trackerFloor(habits: Pick<Habit, 'start_date'>[], now: Date): string {
  let floor = localDayKey(now);
  for (const h of habits) if (h.start_date < floor) floor = h.start_date;
  return floor;
}

export interface MonthDay {
  key: string;
  date: Date;
  day: number;
  /** 0 = domingo … 6 = sábado. */
  weekday: number;
}

/** Días del mes `month` (0–11) de `year`. */
export function monthDays(year: number, month: number): MonthDay[] {
  const last = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: last }, (_, i) => {
    const date = new Date(year, month, i + 1);
    return { key: localDayKey(date), date, day: i + 1, weekday: date.getDay() };
  });
}

/** Letra del día de la semana, empezando por domingo (Date.getDay()). */
export const WEEKDAY_LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'] as const;

export interface TrackerDay extends MonthDay {
  /**
   * True en los días del mes anterior que se anteponen para que la semana en
   * curso empiece completa (ver `trackerDays`). Son celdas normales: se
   * marcan y guardan con su fecha real.
   */
  outside: boolean;
}

export interface TrackerGrid {
  days: TrackerDay[];
  /**
   * Clave del domingo de la semana en curso: la columna que debe quedar
   * pegada a «Hábito» al abrir el tracker. Solo cuando el mes visible es el
   * de `now`; en los demás meses es null y la cuadrícula empieza en el día 1.
   */
  anchorKey: string | null;
}

/**
 * Días de la cuadrícula del tracker para el mes `month` (0–11) de `year`.
 *
 * En el mes en curso, la primera columna visible debe ser el domingo de la
 * semana actual. Si ese domingo cae en el mes anterior (p. ej. el martes
 * 01/12/2026 → domingo 29/11), se anteponen los días desde ese domingo hasta
 * el fin del mes anterior, para que la semana se vea entera.
 */
export function trackerDays(year: number, month: number, now: Date): TrackerGrid {
  const base: TrackerDay[] = monthDays(year, month).map((d) => ({ ...d, outside: false }));
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;
  if (!isCurrentMonth) return { days: base, anchorKey: null };

  const weekStart = startOfLocalWeek(now);
  const anchorKey = localDayKey(weekStart);
  const firstKey = base[0].key;
  if (anchorKey >= firstKey) return { days: base, anchorKey };

  const before: TrackerDay[] = [];
  for (let date = weekStart; localDayKey(date) < firstKey; date = addDays(date, 1)) {
    before.push({
      key: localDayKey(date),
      date,
      day: date.getDate(),
      weekday: date.getDay(),
      outside: true,
    });
  }
  return { days: [...before, ...base], anchorKey };
}

// ─────────────────────────────────────────────────────────────
// Gráfica y mapa de calor
// ─────────────────────────────────────────────────────────────

export type ChartRange = 'week' | 'month' | 'year';

export interface ChartPoint {
  key: string;
  label: string;
  /** Barra: cumplimiento del día (o del mes en la vista anual). */
  value: number | null;
  /** Línea: promedio semanal (o acumulado del año en la vista anual). */
  average: number | null;
}

const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

export function chartSeries(
  habits: HabitLike[],
  index: LogIndex,
  range: ChartRange,
  now: Date
): ChartPoint[] {
  if (range === 'year') {
    const year = now.getFullYear();
    let sum = 0;
    let days = 0;
    return MONTH_SHORT.map((label, month) => {
      const r = monthRange(new Date(year, month, 1));
      const totals = periodCompletion(habits, index, r.from, r.to, now);
      sum += totals.sum;
      days += totals.days;
      return {
        key: `${year}-${String(month + 1).padStart(2, '0')}`,
        label,
        value: totals.ratio,
        average: totals.days === 0 ? null : days === 0 ? null : sum / days,
      };
    });
  }

  const r = range === 'week' ? weekRange(now) : monthRange(now);
  const weekCache = new Map<string, number | null>();
  return dayKeysBetween(r.from, r.to).map((key) => {
    const date = parseDayKey(key);
    const weekFrom = startOfLocalWeek(date);
    const weekKey = localDayKey(weekFrom);
    if (!weekCache.has(weekKey)) {
      weekCache.set(
        weekKey,
        periodCompletion(habits, index, weekFrom, addDays(weekFrom, 6), now).ratio
      );
    }
    const value = dailyCompletion(habits, index, key, now);
    return {
      key,
      label: range === 'week' ? `${WEEKDAY_LETTERS[date.getDay()]} ${date.getDate()}` : String(date.getDate()),
      value,
      average: value === null ? null : (weekCache.get(weekKey) ?? null),
    };
  });
}

export interface HabitHeatmapDay {
  key: string;
  date: Date;
  /** Cumplimiento del día; null si no había nada evaluable. */
  value: number | null;
  /** Fuera del año en curso, antes del inicio del tracker o en el futuro. */
  inactive: boolean;
}

/**
 * Semanas (domingo a sábado) que cubren el año de `now`, una columna por
 * semana, como `heatmapWeeks` de lib/stats.ts.
 */
export function habitYearHeatmap(
  habits: HabitLike[],
  index: LogIndex,
  floorKey: string,
  now: Date
): HabitHeatmapDay[][] {
  const year = yearRange(now);
  const todayKey = localDayKey(now);
  const yearFromKey = localDayKey(year.from);
  const yearToKey = localDayKey(year.to);
  const weeks: HabitHeatmapDay[][] = [];

  for (
    let weekStart = startOfLocalWeek(year.from);
    localDayKey(weekStart) <= yearToKey;
    weekStart = addDays(weekStart, 7)
  ) {
    const week: HabitHeatmapDay[] = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(weekStart, i);
      const key = localDayKey(date);
      const inactive = key < yearFromKey || key > yearToKey || key < floorKey || key > todayKey;
      week.push({
        key,
        date,
        inactive,
        value: inactive ? null : dailyCompletion(habits, index, key, now),
      });
    }
    weeks.push(week);
  }
  return weeks;
}

// ─────────────────────────────────────────────────────────────
// Formato
// ─────────────────────────────────────────────────────────────

/** 0,756 → «76 %». */
export function formatPercent(ratio: number | null): string {
  if (ratio === null) return '—';
  return `${Math.round(ratio * 100)} %`;
}

/** Diferencia en puntos: 0,12 → «+12 %», −0,05 → «−5 %». */
export function formatDelta(delta: number): string {
  const points = Math.round(delta * 100);
  if (points === 0) return '0 %';
  return `${points > 0 ? '+' : '−'}${Math.abs(points)} %`;
}
