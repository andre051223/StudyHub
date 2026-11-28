'use client';

import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { chartSeries, type ChartRange, type HabitLike, type LogIndex } from '@/lib/habits';
import { cn } from '@/lib/utils';

interface Props {
  habits: HabitLike[];
  index: LogIndex;
  now: Date;
}

const RANGES: { value: ChartRange; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
  { value: 'year', label: 'Año' },
];

const LINE_LABEL: Record<ChartRange, string> = {
  week: 'Promedio de la semana',
  month: 'Promedio semanal',
  year: 'Acumulado del año',
};

const BAR_LABEL: Record<ChartRange, string> = {
  week: 'Cumplimiento del día',
  month: 'Cumplimiento del día',
  year: 'Cumplimiento del mes',
};

/** Barras de cumplimiento y línea de promedio. Los datos salen de lib/habits.ts. */
export function HabitChart({ habits, index, now }: Props) {
  const [range, setRange] = useState<ChartRange>('month');

  const data = useMemo(
    () =>
      chartSeries(habits, index, range, now).map((p) => ({
        label: p.label,
        value: p.value === null ? null : Math.round(p.value * 100),
        average: p.average === null ? null : Math.round(p.average * 100),
      })),
    [habits, index, range, now]
  );

  return (
    <section className="bg-[var(--color-surface)] rounded-xl p-5 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="heading-section text-[var(--color-text)]">Cumplimiento</h2>
        <div
          role="group"
          aria-label="Periodo de la gráfica"
          className="inline-flex rounded-lg border border-[var(--color-gray-border)] p-0.5"
        >
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setRange(r.value)}
              aria-pressed={range === r.value}
              className={cn(
                'px-3 py-1 text-sm rounded-md transition-colors',
                range === r.value
                  ? 'bg-[var(--color-primary)] text-[var(--color-on-primary)]'
                  : 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-gray-border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: 'var(--color-text-soft)' }}
            interval={range === 'month' ? 2 : 0}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={(v: number) => `${v} %`}
            tick={{ fontSize: 11, fill: 'var(--color-text-soft)' }}
          />
          <Tooltip
            formatter={(value, name) => [
              value === null || value === undefined ? '—' : `${value} %`,
              name === 'value' ? BAR_LABEL[range] : LINE_LABEL[range],
            ]}
            contentStyle={{
              borderRadius: '8px',
              border: '1px solid var(--color-gray-border)',
              background: 'var(--color-surface)',
              color: 'var(--color-text)',
              fontSize: '12px',
            }}
            cursor={{ fill: 'var(--color-gray-light)' }}
          />
          <Bar dataKey="value" fill="var(--color-primary)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Line
            dataKey="average"
            type="monotone"
            stroke="var(--color-text-soft)"
            strokeWidth={2}
            strokeDasharray="4 3"
            dot={false}
            connectNulls={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <p className="text-meta mt-2 flex flex-wrap gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[var(--color-primary)]" aria-hidden />
          {BAR_LABEL[range]}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-[var(--color-text-soft)]" aria-hidden />
          {LINE_LABEL[range]}
        </span>
      </p>
    </section>
  );
}
