'use client';

import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Habit } from '@/lib/types';
import { SKIPPED, type HabitDayValue } from '@/lib/habits';
import { cn } from '@/lib/utils';
import { formatHabitValue } from './habitIcons';

interface Props {
  habit: Habit;
  dayLabel: string;
  /** Posición de la celda que lo abrió, en coordenadas de la ventana. */
  anchor: DOMRect;
  /** Valor del día o `SKIPPED` si está en N/A. */
  value: HabitDayValue;
  onChange: (value: HabitDayValue) => void;
  onClose: () => void;
}

const WIDTH = 240;
const HEIGHT = 190;
const MAX_VALUE = 100000;

/**
 * Control pequeño para escribir el valor de un hábito cuantitativo: − / campo
 * / +, y el botón N/A (descanso o imprevisto: el día no cuenta). Escribir un
 * valor quita el N/A. Es `position: fixed` porque la cuadrícula tiene scroll propio y un
 * popover absoluto quedaría recortado por él.
 */
export function HabitQuantityPopover({ habit, dayLabel, anchor, value: stored, onChange, onClose }: Props) {
  const skipped = stored === SKIPPED;
  const value = skipped ? 0 : stored;
  const [draft, setDraft] = useState(skipped ? '' : draftOf(value));
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = `habit-qty-${habit.id}`;

  useEffect(() => {
    inputRef.current?.select();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function commit(next: number) {
    const clean = Math.min(MAX_VALUE, Math.max(0, Math.round(next * 100) / 100));
    setDraft(draftOf(clean));
    if (clean !== value || skipped) onChange(clean);
  }

  function toggleSkipped() {
    if (skipped) {
      setDraft(draftOf(0));
      onChange(0);
    } else {
      setDraft('');
      onChange(SKIPPED);
    }
  }

  function commitDraft() {
    // «1,5» (coma decimal) y «1.5» valen lo mismo; con coma, los puntos son
    // separadores de miles («1.000,5»).
    const text = draft.trim();
    // En N/A el campo está vacío: cerrarlo sin escribir no quita el N/A.
    if (skipped && text === '') return;
    const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
    const parsed = normalized === '' ? 0 : Number(normalized);
    if (Number.isFinite(parsed)) commit(parsed);
    else setDraft(skipped ? '' : draftOf(value));
  }

  // Debajo de la celda si cabe; si no, encima. Siempre dentro de la ventana.
  const viewportW = typeof window === 'undefined' ? 1024 : window.innerWidth;
  const viewportH = typeof window === 'undefined' ? 768 : window.innerHeight;
  const left = Math.max(8, Math.min(viewportW - WIDTH - 8, anchor.left + anchor.width / 2 - WIDTH / 2));
  const below = anchor.bottom + 6 + HEIGHT < viewportH;
  const top = below ? anchor.bottom + 6 : Math.max(8, anchor.top - HEIGHT - 6);

  const target = habit.target_value ?? 0;
  const unit = habit.unit ?? '';
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;

  return (
    <>
      <button
        type="button"
        aria-label="Cerrar"
        tabIndex={-1}
        className="fixed inset-0 z-40 cursor-default"
        onClick={() => {
          commitDraft();
          onClose();
        }}
      />
      <div
        role="dialog"
        aria-labelledby={titleId}
        className="fixed z-50 rounded-xl border border-[var(--color-gray-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card-hover)] p-3"
        style={{ left, top, width: WIDTH }}
      >
        <p id={titleId} className="text-sm font-medium text-[var(--color-text)] truncate">
          {habit.name} · {dayLabel}
        </p>
        <div className="flex items-center gap-2 mt-2">
          <button
            type="button"
            onClick={() => commit(value - 1)}
            aria-label="Restar 1"
            className="w-11 h-11 shrink-0 rounded-lg border border-[var(--color-gray-border)] flex items-center justify-center text-[var(--color-text)] hover:bg-[var(--color-gray-light)]"
          >
            <Minus size={16} />
          </button>
          <input
            ref={inputRef}
            inputMode="decimal"
            value={draft}
            placeholder={skipped ? 'N/A' : undefined}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDraft();
                onClose();
              }
            }}
            aria-label={`Valor de ${habit.name}${unit ? ` en ${unit}` : ''}`}
            className="min-w-0 flex-1 h-11 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-center text-lg font-semibold tabular-nums text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
          />
          <button
            type="button"
            onClick={() => commit(value + 1)}
            aria-label="Sumar 1"
            className="w-11 h-11 shrink-0 rounded-lg border border-[var(--color-gray-border)] flex items-center justify-center text-[var(--color-text)] hover:bg-[var(--color-gray-light)]"
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 mt-2">
          <p className="text-meta">
            {skipped ? (
              'No cuenta para la racha'
            ) : (
              <>
                Meta: {formatHabitValue(target)}
                {unit ? ` ${unit}` : ''} · {pct} %
              </>
            )}
          </p>
          <button
            type="button"
            onClick={toggleSkipped}
            aria-pressed={skipped}
            title="Día de descanso o imprevisto: no cuenta para la racha ni para el porcentaje"
            className={cn(
              'h-8 px-3 shrink-0 rounded-lg text-xs font-semibold border transition-colors',
              skipped
                ? 'border-[var(--color-text-soft)] bg-[var(--color-gray-light)] text-[var(--color-text)]'
                : 'border-dashed border-[var(--color-gray-border)] text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
            )}
          >
            {skipped ? 'Quitar N/A' : 'N/A'}
          </button>
        </div>
      </div>
    </>
  );
}

/** Texto editable: coma decimal y sin separador de miles («1000», «1,5»). */
function draftOf(value: number): string {
  return value.toLocaleString('es-CO', { maximumFractionDigits: 2, useGrouping: false });
}
