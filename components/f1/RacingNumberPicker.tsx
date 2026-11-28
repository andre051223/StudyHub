'use client';

import { useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * Selector del número de piloto: «Sin número» y una cuadrícula del 1 al 99.
 *
 * Es un `radiogroup` con el patrón de ARIA: una sola parada de tabulación (la
 * opción elegida) y las flechas mueven la selección. La cuadrícula siempre
 * tiene 10 columnas, así que ↑ y ↓ saltan de diez en diez.
 */

const COLUMNS = 10;
/** Opción 0 = «Sin número»; 1–99 = el número. */
const OPTIONS: (number | null)[] = [null, ...Array.from({ length: 99 }, (_, i) => i + 1)];

interface Props {
  value: number | null;
  onChange: (value: number | null) => void;
  labelledBy: string;
}

export function RacingNumberPicker({ value, onChange, labelledBy }: Props) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, OPTIONS.indexOf(value));

  function select(index: number) {
    const clamped = Math.min(OPTIONS.length - 1, Math.max(0, index));
    onChange(OPTIONS[clamped]);
    refs.current[clamped]?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent, index: number) {
    // «Sin número» va en su propia fila: desde ella, ↓ entra en el 1.
    const delta: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: index === 0 ? 1 : COLUMNS,
      ArrowUp: index <= COLUMNS ? -index : -COLUMNS,
    };
    if (e.key in delta) {
      e.preventDefault();
      select(index + delta[e.key]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      select(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      select(OPTIONS.length - 1);
    }
  }

  const optionClass = (selected: boolean) =>
    cn(
      'rounded-[var(--radius-sm)] border font-display font-bold tabular-nums transition-colors',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]',
      selected
        ? 'bg-[var(--color-primary)] border-[var(--color-primary)] text-[var(--color-on-primary)]'
        : 'border-[var(--color-gray-border)] text-[var(--color-text-soft)] hover:border-[var(--color-gray-mid)] hover:text-[var(--color-text)]'
    );

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="space-y-2">
      <button
        ref={(el) => { refs.current[0] = el; }}
        type="button"
        role="radio"
        aria-checked={value === null}
        tabIndex={selectedIndex === 0 ? 0 : -1}
        onClick={() => select(0)}
        onKeyDown={(e) => onKeyDown(e, 0)}
        className={cn(optionClass(value === null), 'px-3 h-8 text-sm')}
      >
        Sin número
      </button>
      <div className="grid grid-cols-10 gap-1">
        {OPTIONS.slice(1).map((n, i) => {
          const index = i + 1;
          const selected = value === n;
          return (
            <button
              key={n}
              ref={(el) => { refs.current[index] = el; }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`Número ${n}`}
              tabIndex={selectedIndex === index ? 0 : -1}
              onClick={() => select(index)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={cn(optionClass(selected), 'aspect-square min-h-7 text-xs sm:text-sm italic')}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}
