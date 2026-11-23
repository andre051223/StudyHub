'use client';

import { useRef } from 'react';
import { Keyboard, PenLine, Type } from 'lucide-react';
import { cn } from '@/lib/utils';
import { INPUT_MODES, type InputMode } from '@/lib/ink/input';

const OPTIONS: Record<InputMode, { label: string; hint: string; icons: React.ReactNode }> = {
  auto: {
    label: 'Lápiz y teclado',
    hint: 'El lápiz dibuja (también sobre las gráficas) y el teclado escribe; el dedo desplaza, coloca el cursor y selecciona objetos',
    icons: (
      <>
        <PenLine size={15} aria-hidden />
        <Keyboard size={15} aria-hidden />
      </>
    ),
  },
  draw: {
    label: 'Solo dibujo',
    hint: 'El lápiz y el ratón dibujan; el dedo solo desplaza y no abre el teclado',
    icons: <PenLine size={15} aria-hidden />,
  },
  text: { label: 'Solo texto', hint: 'Nada dibuja: lápiz, dedo y ratón colocan el cursor', icons: <Type size={15} aria-hidden /> },
};

/**
 * Control segmentado del modo de entrada de la página (Alt+M lo alterna).
 * Desde 1280 px se ven los tres nombres; entre 768 y 1280 px solo el del modo
 * activo y, por debajo, solo iconos. El nombre siempre va en `aria-label`.
 */
export function InputModeSelector({ value, onChange }: { value: InputMode; onChange: (mode: InputMode) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  // Patrón radiogroup: las flechas mueven la selección.
  function onKeyDown(e: React.KeyboardEvent, index: number) {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (index + delta + INPUT_MODES.length) % INPUT_MODES.length;
    onChange(INPUT_MODES[next]);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Modo de entrada (Alt+M)"
      className="inline-flex items-center rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface-soft)] p-0.5 shrink-0"
    >
      {INPUT_MODES.map((mode, i) => {
        const o = OPTIONS[mode];
        const checked = value === mode;
        return (
          <button
            key={mode}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={o.label}
            title={`${o.label}: ${o.hint} (Alt+M)`}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(mode)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'inline-flex items-center justify-center gap-1 rounded-md px-2 h-8 min-w-8 text-xs transition-colors',
              'pointer-coarse:h-11 pointer-coarse:min-w-11',
              checked
                ? 'bg-[var(--color-surface)] text-[var(--color-primary)] font-medium shadow-[var(--shadow-card)]'
                : 'text-[var(--color-text-soft)] hover:text-[var(--color-text)]'
            )}
          >
            {o.icons}
            {/* Con pantalla ancha se ven los tres nombres; en tablet vertical
                solo el del modo activo, para que se sepa cuál es sin amontonar. */}
            <span className={checked ? 'hidden md:inline' : 'hidden xl:inline'}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
