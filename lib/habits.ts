/**
 * Métricas de hábitos: ÚNICA fuente de verdad, igual que lib/stats.ts para el
 * estudio. Ninguna pantalla calcula cumplimientos ni rachas por su cuenta.
 *
 * Reglas que este módulo hace cumplir:
 *
 * - **Día evaluable** de un hábito: está en `schedule_days`, es ≥
 *   `start_date`, es ≤ hoy (local) y es anterior al día en que se archivó.
 *   Los días futuros y los no programados no cuentan, ni a favor ni en contra.
 * - **N/A** (`SKIPPED`): el usuario marca un día evaluable como descanso o
 *   imprevisto. Ese día sigue siendo marcable (para quitar el N/A), pero no
 *   cuenta: no rompe ni suma a la racha y queda fuera de los porcentajes,
 *   igual que un día no programado. Las métricas preguntan `countsOnDay`;
 *   `isEvaluableDay` solo dice si la casilla se puede marcar.
 * - **Cumplimiento de un día:** `boolean` → 1 si `value = 1`, si no 0.
 *   `quantity` → `min(value / target_value, 1)`, así que 6 de 8 vasos = 0,75.
 *   «Cumplido» significa llegar a 1.
 * - **Días como claves locales** `YYYY-MM-DD` con `localDayKey()`. Una clave
 *   se convierte en fecha con `parseDayKey()`, nunca con `new Date(clave)`:
 *   esa forma la interpreta como medianoche UTC, que en Colombia es el día
 *   anterior a las 19:00.
 * - **Año de hábitos.** Un año de hábitos empieza el 1 de enero, salvo los de
 *   `HABIT_YEAR_STARTS`, que empiezan antes («borrón y cuenta nueva»). Los
 *   días que adelanta pertenecen a enero de ese año y no al diciembre
 *   anterior: tracker, tarjetas, gráfica y mapa de calor usan siempre
 *   `monthRange`, `yearRange` y `habitPeriodOf`, nunca `getFullYear()` ni
 *   `getMonth()` directamente.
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
} from './stats';

export type HabitLike = Pick<
  Habit,
  'id' | 'kind' | 'target_value' | 'schedule_days' | 'start_date' | 'archived_at'
>;
export type HabitLogLike = Pick<HabitLog, 'habit_id' | 'log_date' | 'value'> &
  Partial<Pick<HabitLog, 'skipped'>>;

/** Marca de un día en N/A (descanso o imprevisto): no cuenta para nada. */
export const SKIPPED = 'skip' as const;

/** Lo registrado en un día: un valor (1/0 en los sí/no) o `SKIPPED`. */
export type HabitDayValue = number | typeof SKIPPED;

/** Registro por hábito y día: clave `habitId|YYYY-MM-DD`. */
export type LogIndex = Map<string, HabitDayValue>;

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
  for (const log of logs) {
    index.set(logKey(log.habit_id, log.log_date), log.skipped ? SKIPPED : Number(log.value));
  }
  return index;
}

/** Fila que se guarda en `habit_logs` para un valor del tracker. */
export function logRowOf(value: HabitDayValue): { value: number; skipped: boolean } {
  return value === SKIPPED ? { value: 0, skipped: true } : { value, skipped: false };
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

export function isSkipped(habit: Pick<HabitLike, 'id'>, index: LogIndex, dayKey: string): boolean {
  return index.get(logKey(habit.id, dayKey)) === SKIPPED;
}

/**
 * El día cuenta en métricas y rachas: es evaluable y no está en N/A. Los días
 * en N/A se tratan como no programados: ni a favor ni en contra.
 */
export function countsOnDay(habit: HabitLike, index: LogIndex, dayKey: string, now: Date): boolean {
  return isEvaluableDay(habit, dayKey, now) && !isSkipped(habit, index, dayKey);
}

/** Cumplimiento 0–1 de un valor registrado. Sin registro o en N/A = 0. */
export function completionOf(
  habit: Pick<HabitLike, 'kind' | 'target_value'>,
  value: HabitDayValue | undefined
): number {
  if (value === undefined || value === SKIPPED || !Number.isFinite(value) || value <= 0) return 0;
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

/** Promedio de los hábitos que cuentan ese día; null si no hay ninguno. */
export function dailyCompletion(
  habits: HabitLike[],
  index: LogIndex,
  dayKey: string,
  now: Date
): number | null {
  let sum = 0;
  let count = 0;
  for (const habit of habits) {
    if (!countsOnDay(habit, index, dayKey, now)) continue;
    sum += dayCompletion(habit, index, dayKey);
    count += 1;
  }
  return count === 0 ? null : sum / count;
}

export interface PeriodTotals {
  /** Suma de cumplimientos de los días que cuentan (evaluables y no N/A). */
  sum: number;
  /** Número de pares (hábito, día) que cuentan. */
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
      if (!countsOnDay(habit, index, key, now)) continue;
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

/**
 * Semana de domingo a sábado que contiene `now`.
 *
 * Una semana no cruza un inicio de `HABIT_YEAR_STARTS`: el borrón la parte
 * en dos. El lunes 28/12/2026 la semana va del 28 al sábado 02/01/2027, y el
 * domingo 27 queda solo en la suya (la última de 2026). Así ningún día de
 * antes del borrón cuenta en «Esta semana».
 */
export function weekRange(now: Date): DateRange {
  const from = startOfLocalWeek(now);
  const to = addDays(from, 6);
  const fromKey = localDayKey(from);
  const toKey = localDayKey(to);
  const fresh = Object.values(HABIT_YEAR_STARTS).find((key) => key > fromKey && key <= toKey);
  if (!fresh) return { from, to };
  return localDayKey(now) >= fresh
    ? { from: parseDayKey(fresh), to }
    : { from, to: addDays(parseDayKey(fresh), -1) };
}

/**
 * Años de hábitos que no empiezan el 1 de enero: año → primer día (clave
 * local). Los días entre ese inicio y el 31 de diciembre anterior cuentan
 * como enero de ese año y no como diciembre del anterior.
 *
 * - 2027: «borrón y cuenta nueva» del lunes 28/12/2026. Ese día es el primer
 *   día de 2027; enero de 2027 va del 28/12/2026 al 31/01/2027 y diciembre
 *   de 2026 termina el domingo 27. Los registros anteriores se borraron
 *   (supabase/migrations/015_habits_fresh_start_2027.sql).
 */
export const HABIT_YEAR_STARTS: Readonly<Record<number, string>> = {
  2027: '2026-12-28',
};

/** Primer día del año de hábitos `year`. */
export function habitYearStart(year: number): Date {
  const key = HABIT_YEAR_STARTS[year];
  return key ? parseDayKey(key) : new Date(year, 0, 1);
}

/** Primer día del mes `month` (0–11, se normaliza fuera de rango) del año de hábitos. */
function habitMonthStart(year: number, month: number): Date {
  const first = new Date(year, month, 1);
  return first.getMonth() === 0 ? habitYearStart(first.getFullYear()) : first;
}

export interface HabitPeriod {
  /** Año de hábitos. */
  year: number;
  /** 0–11 dentro de ese año. */
  month: number;
}

/**
 * Año y mes de hábitos al que pertenece un día. Coincide con el calendario
 * salvo cerca de un inicio de `HABIT_YEAR_STARTS`: el 28/12/2026 es enero
 * de 2027.
 */
export function habitPeriodOf(date: Date): HabitPeriod {
  const key = localDayKey(date);
  const year = date.getFullYear();
  if (key >= localDayKey(habitYearStart(year + 1))) return { year: year + 1, month: 0 };
  if (key < localDayKey(habitYearStart(year))) return { year: year - 1, month: 11 };
  return { year, month: date.getMonth() };
}

/**
 * Mes `month` (0–11; fuera de rango se normaliza: −1 es diciembre del año
 * anterior) del año de hábitos `year`.
 */
export function habitMonthRange(year: number, month: number): DateRange {
  return {
    from: habitMonthStart(year, month),
    to: addDays(habitMonthStart(year, month + 1), -1),
  };
}

/** Mes de hábitos que contiene `now`. */
export function monthRange(now: Date): DateRange {
  const p = habitPeriodOf(now);
  return habitMonthRange(p.year, p.month);
}

/** Año de hábitos `year` completo. */
export function habitYearRange(year: number): DateRange {
  return { from: habitYearStart(year), to: addDays(habitYearStart(year + 1), -1) };
}

/** Año de hábitos que contiene `now`. */
export function yearRange(now: Date): DateRange {
  return habitYearRange(habitPeriodOf(now).year);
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
  // La semana que acaba justo antes: la completa anterior, o el trozo previo
  // al borrón si esta semana lo cruza.
  const prevWeek = weekRange(addDays(week.from, -1));

  const period = habitPeriodOf(now);
  const month = habitMonthRange(period.year, period.month);
  const prevMonth = habitMonthRange(period.year, period.month - 1);

  const year = habitYearRange(period.year);
  const prevYear = habitYearRange(period.year - 1);

  const ratio = (r: DateRange) => periodCompletion(habits, index, r.from, r.to, now).ratio;

  return {
    today: compare(
      dailyCompletion(habits, index, todayKey, now),
      dailyCompletion(habits, index, yesterdayKey, now)
    ),
    week: compare(ratio(week), ratio(prevWeek)),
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
 * Días evaluables cumplidos seguidos hasta hoy. Un día no programado o en N/A
 * no rompe la racha (simplemente no cuenta). Hoy, si aún no está cumplido,
 * tampoco la rompe: el día no ha terminado.
 */
export function currentStreak(habit: HabitLike, index: LogIndex, now: Date): number {
  let streak = 0;
  const todayKey = localDayKey(now);
  for (let d = startOfLocalDay(now); ; d = addDays(d, -1)) {
    const key = localDayKey(d);
    if (key < habit.start_date) break;
    if (!countsOnDay(habit, index, key, now)) continue;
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
    if (!countsOnDay(habit, index, key, now)) continue;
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
   * True en los días que no son del mes de calendario visible: los del mes
   * anterior que se anteponen para que la semana en curso empiece completa
   * (ver `trackerDays`) y los de diciembre que un inicio de
   * `HABIT_YEAR_STARTS` mete en enero. Son celdas normales: se marcan y
   * guardan con su fecha real.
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

function trackerDay(date: Date, month: number): TrackerDay {
  return {
    key: localDayKey(date),
    date,
    day: date.getDate(),
    weekday: date.getDay(),
    outside: date.getMonth() !== month,
  };
}

/**
 * Días de la cuadrícula del tracker para el mes de hábitos `month` (0–11)
 * de `year` (ver `habitMonthRange`: enero de 2027 empieza el 28/12/2026).
 *
 * En el mes en curso, la primera columna visible debe ser el domingo de la
 * semana actual. Si ese domingo cae en el mes anterior (p. ej. el martes
 * 01/12/2026 → domingo 29/11), se anteponen los días desde ese domingo hasta
 * el fin del mes anterior, para que la semana se vea entera.
 *
 * Excepción: un año de `HABIT_YEAR_STARTS` no antepone días de antes de su
 * inicio, porque lo anterior quedó cerrado con el borrón. Ahí el ancla es el
 * primer día del año.
 */
export function trackerDays(year: number, month: number, now: Date): TrackerGrid {
  const range = habitMonthRange(year, month);
  const base = dayKeysBetween(range.from, range.to).map((key) => trackerDay(parseDayKey(key), month));
  const current = habitPeriodOf(now);
  const isCurrentMonth = current.year === year && current.month === month;
  if (!isCurrentMonth) return { days: base, anchorKey: null };

  const weekStart = startOfLocalWeek(now);
  const firstKey = base[0].key;
  if (localDayKey(weekStart) >= firstKey) return { days: base, anchorKey: localDayKey(weekStart) };
  if (month === 0 && HABIT_YEAR_STARTS[year]) return { days: base, anchorKey: firstKey };

  const before: TrackerDay[] = [];
  for (let date = weekStart; localDayKey(date) < firstKey; date = addDays(date, 1)) {
    before.push({ ...trackerDay(date, month), outside: true });
  }
  return { days: [...before, ...base], anchorKey: localDayKey(weekStart) };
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
    const year = habitPeriodOf(now).year;
    let sum = 0;
    let days = 0;
    return MONTH_SHORT.map((label, month) => {
      const r = habitMonthRange(year, month);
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
    const week = weekRange(date);
    const weekKey = localDayKey(week.from);
    if (!weekCache.has(weekKey)) {
      weekCache.set(weekKey, periodCompletion(habits, index, week.from, week.to, now).ratio);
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
  /** Fuera del año de hábitos en curso, antes del inicio del tracker o en el futuro. */
  inactive: boolean;
}

/**
 * Semanas (domingo a sábado) que cubren el año de hábitos de `now`, una
 * columna por semana, como `heatmapWeeks` de lib/stats.ts.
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
