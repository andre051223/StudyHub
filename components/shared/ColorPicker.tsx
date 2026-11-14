'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

/** Paleta común de 12 colores (la misma de categorías y hábitos). */
export const PRESET_COLORS = [
  '#67b31f', '#3b82f6', '#f97316', '#ef4444',
  '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b',
  '#6366f1', '#10b981', '#64748b', '#dc2626',
];

const HEX = /^#[0-9a-fA-F]{6}$/;

interface Props {
  value: string;
  onChange: (color: string) => void;
  /** Texto del `<legend>`. */
  label?: string;
}

/** Paleta de 12 colores, selector nativo y campo hexadecimal. */
export function ColorPicker({ value, onChange, label = 'Color' }: Props) {
  const [hex, setHex] = useState(value);
  // Si el color cambia desde la paleta, el campo de texto lo sigue.
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setHex(value);
  }

  function commitHex(text: string) {
    const candidate = text.startsWith('#') ? text : `#${text}`;
    if (HEX.test(candidate)) onChange(candidate.toLowerCase());
    else setHex(value);
  }

  return (
    <fieldset>
      <legend className="block text-sm font-medium text-[var(--color-text)] mb-2">{label}</legend>
      <div className="flex items-center gap-2 flex-wrap">
        {PRESET_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            aria-label={`Color ${c}`}
            aria-pressed={value.toLowerCase() === c}
            className={cn(
              'w-7 h-7 rounded-full transition-transform',
              value.toLowerCase() === c
                ? 'scale-110 ring-2 ring-offset-2 ring-[var(--color-text)] ring-offset-[var(--color-surface)]'
                : 'hover:scale-110'
            )}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
      <div className="flex items-center gap-2 mt-3">
        <input
          type="color"
          value={HEX.test(value) ? value : '#67b31f'}
          onChange={(e) => onChange(e.target.value)}
          className="w-9 h-9 rounded cursor-pointer border border-[var(--color-gray-border)] bg-transparent"
          aria-label="Elegir un color personalizado"
        />
        <input
          type="text"
          value={hex}
          onChange={(e) => setHex(e.target.value.trim())}
          onBlur={(e) => commitHex(e.target.value.trim())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitHex(hex);
            }
          }}
          maxLength={7}
          spellCheck={false}
          aria-label="Color en hexadecimal"
          placeholder="#67b31f"
          className="w-28 px-3 py-2 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        />
      </div>
    </fieldset>
  );
}
