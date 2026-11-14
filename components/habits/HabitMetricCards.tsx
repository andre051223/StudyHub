'use client';

import { formatDelta, formatPercent, type HabitSummary, type PeriodSummary } from '@/lib/habits';

interface Props {
  summary: HabitSummary | null;
}

const CARDS: { key: keyof HabitSummary; title: string; previous: string }[] = [
  { key: 'today', title: 'Hoy', previous: 'ayer' },
  { key: 'week', title: 'Esta semana', previous: 'la semana pasada' },
  { key: 'month', title: 'Este mes', previous: 'el mes pasado' },
  { key: 'year', title: 'Este año', previous: 'el año pasado' },
];

/** Las cuatro tarjetas de cumplimiento. Los números vienen de lib/habits.ts. */
export function HabitMetricCards({ summary }: Props) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {CARDS.map((card) => (
        <MetricCard
          key={card.key}
          title={card.title}
          previousLabel={card.previous}
          data={summary?.[card.key] ?? null}
        />
      ))}
    </div>
  );
}

function MetricCard({
  title,
  previousLabel,
  data,
}: {
  title: string;
  previousLabel: string;
  data: PeriodSummary | null;
}) {
  const pct = data?.current == null ? 0 : Math.round(data.current * 100);
  const delta = data?.delta ?? null;

  return (
    <section className="bg-[var(--color-surface)] rounded-xl p-4 sm:p-5 shadow-[var(--shadow-card)]">
      <h2 className="text-eyebrow mb-2">{title}</h2>
      <p className="text-2xl sm:text-3xl font-bold text-[var(--color-text)] tabular-nums">
        {formatPercent(data?.current ?? null)}
      </p>
      <div
        className="mt-3 h-2 rounded-full bg-[var(--color-gray-light)] overflow-hidden"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Cumplimiento: ${title.toLowerCase()}`}
      >
        <div
          className="h-full rounded-full bg-[var(--color-primary)] transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-meta mt-2 min-h-[1.1em]">
        {delta === null ? (
          data?.current == null ? 'Sin días que evaluar' : ''
        ) : (
          <>
            <span
              className={
                delta > 0.005
                  ? 'text-[var(--color-primary)] font-medium'
                  : delta < -0.005
                    ? 'text-red-500 dark:text-red-400 font-medium'
                    : ''
              }
            >
              {formatDelta(delta)}
            </span>{' '}
            frente a {previousLabel}
          </>
        )}
      </p>
    </section>
  );
}
