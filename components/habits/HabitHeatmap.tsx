'use client';

import { useMemo } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { heatmapLevel } from '@/lib/stats';
import { formatPercent, habitPeriodOf, habitYearHeatmap, type HabitLike, type LogIndex } from '@/lib/habits';

interface Props {
  habits: HabitLike[];
  index: LogIndex;
  floorKey: string;
  now: Date;
}

/** Mismos niveles que StudyHeatmap: verde de marca a cuatro opacidades. */
const LEVEL_STYLE: Record<number, { background: string; opacity?: number }> = {
  0: { background: 'var(--color-gray-border)' },
  1: { background: 'var(--color-primary)', opacity: 0.28 },
  2: { background: 'var(--color-primary)', opacity: 0.5 },
  3: { background: 'var(--color-primary)', opacity: 0.75 },
  4: { background: 'var(--color-primary)', opacity: 1 },
};

/** Filas de domingo a sábado; solo se etiquetan lunes, miércoles y viernes. */
const WEEKDAY_LABELS = ['', 'Lun', '', 'Mié', '', 'Vie', ''];
const CELL = 11;

/** Mapa de calor anual del cumplimiento diario (domingo a sábado por columna). */
export function HabitHeatmap({ habits, index, floorKey, now }: Props) {
  // Año de hábitos: el 28/12/2026 ya es 2027 (HABIT_YEAR_STARTS en lib/habits.ts).
  const year = habitPeriodOf(now).year;
  const { weeks, monthLabels } = useMemo(() => {
    const grid = habitYearHeatmap(habits, index, floorKey, now);
    const labels: { index: number; label: string }[] = [];
    let lastMonth = -1;
    grid.forEach((week, i) => {
      // La etiqueta va en la primera semana que ya tiene un día del mes nuevo
      // dentro del año en curso; el mes es el de hábitos, así que los últimos
      // días de diciembre que abren 2027 se rotulan «ene».
      const day = week.find((d) => habitPeriodOf(d.date).year === year) ?? week[0];
      const month = habitPeriodOf(day.date).month;
      if (month !== lastMonth) {
        labels.push({ index: i, label: format(new Date(year, month, 1), 'LLL', { locale: es }) });
        lastMonth = month;
      }
    });
    return { weeks: grid, monthLabels: labels };
  }, [habits, index, floorKey, now, year]);

  const columns = `repeat(${weeks.length}, ${CELL}px)`;
  const rows = `repeat(7, ${CELL}px)`;

  return (
    <section className="bg-[var(--color-surface)] rounded-xl p-5 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h2 className="heading-section text-[var(--color-text)]">Constancia en {year}</h2>
        <p className="text-meta">Cumplimiento diario de todos los hábitos</p>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex gap-1.5 min-w-max">
          <div className="grid gap-[3px] pr-1" style={{ gridTemplateRows: rows, paddingTop: 15 }} aria-hidden>
            {WEEKDAY_LABELS.map((label, i) => (
              <span
                key={i}
                className="text-[9px] text-[var(--color-gray-mid)] text-right"
                style={{ lineHeight: `${CELL}px` }}
              >
                {label}
              </span>
            ))}
          </div>

          <div>
            <div className="grid gap-[3px] mb-1" style={{ gridTemplateColumns: columns }} aria-hidden>
              {weeks.map((_, i) => (
                <span key={i} className="text-[9px] leading-3 text-[var(--color-gray-mid)] whitespace-nowrap">
                  {monthLabels.find((m) => m.index === i)?.label ?? ''}
                </span>
              ))}
            </div>

            <div className="grid grid-flow-col gap-[3px]" style={{ gridTemplateRows: rows, gridTemplateColumns: columns }}>
              {weeks.flat().map((day) => {
                const label = format(day.date, "d 'de' LLLL", { locale: es });
                if (day.inactive || day.value === null) {
                  return (
                    <span
                      key={day.key}
                      title={day.inactive ? undefined : `${label}: sin hábitos programados o todos en N/A`}
                      className="rounded-[2px] border border-dashed border-[var(--color-gray-border)] opacity-50"
                      style={{ width: CELL, height: CELL }}
                    />
                  );
                }
                return (
                  <span
                    key={day.key}
                    title={`${label}: ${formatPercent(day.value)}`}
                    className="rounded-[2px]"
                    style={{ width: CELL, height: CELL, ...LEVEL_STYLE[heatmapLevel(day.value * 100, 100)] }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5 mt-2 text-meta">
        <span>0 %</span>
        {[0, 1, 2, 3, 4].map((level) => (
          <span key={level} className="w-[11px] h-[11px] rounded-[2px]" style={LEVEL_STYLE[level]} aria-hidden />
        ))}
        <span>100 %</span>
      </div>
    </section>
  );
}
