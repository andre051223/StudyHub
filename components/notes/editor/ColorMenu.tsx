'use client';

import { Ban } from 'lucide-react';
import { INK_COLORS } from '@/lib/ink/tools';
import { cn } from '@/lib/utils';
import { RibbonPopover, keepFocus } from './ribbon';

interface Props {
  label: string;
  icon: React.ReactNode;
  /** Color aplicado donde está el cursor; null = sin color propio. */
  value: string | null;
  onChange: (color: string) => void;
  /** Sin onClear no se ofrece quitar el color (p. ej. el borde de una forma). */
  onClear?: () => void;
  /** Texto del botón que quita el color («Automático», «Sin resaltado»). */
  clearLabel?: string;
}

/**
 * Color de texto o de resaltado, con la misma paleta de 16 colores de la
 * tinta y un selector personalizado. El botón muestra una barra con el color
 * actual, como en OneNote.
 */
export function ColorMenu({ label, icon, value, onChange, onClear, clearLabel }: Props) {
  const current = value?.toLowerCase() ?? null;
  return (
    <RibbonPopover
      label={label}
      width={232}
      trigger={
        <span className="flex flex-col items-center leading-none">
          {icon}
          <span
            aria-hidden
            className="mt-0.5 block w-4 h-[3px] rounded-full"
            style={{ backgroundColor: value ?? 'transparent', boxShadow: value ? undefined : 'inset 0 0 0 1px var(--color-gray-border)' }}
          />
        </span>
      }
    >
      {(close) => (
        <div className="space-y-2">
          {onClear && (
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={() => {
                onClear();
                close();
              }}
              className={cn(
                'w-full flex items-center gap-2 text-sm px-2 h-9 pointer-coarse:h-11 rounded-md hover:bg-[var(--color-gray-light)]',
                current === null ? 'text-[var(--color-primary)] font-medium' : 'text-[var(--color-text)]'
              )}
            >
              <Ban size={14} /> {clearLabel}
            </button>
          )}
          <div className="grid grid-cols-8 gap-1.5" role="radiogroup" aria-label={label}>
            {INK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={current === c}
                aria-label={`Color ${c}`}
                title={c}
                onMouseDown={keepFocus}
                onClick={() => {
                  onChange(c);
                  close();
                }}
                className={cn(
                  'w-6 h-6 pointer-coarse:w-7 pointer-coarse:h-7 rounded-full transition-transform',
                  current === c ? 'ring-2 ring-offset-1 ring-[var(--color-text)] ring-offset-[var(--color-surface)]' : 'hover:scale-110'
                )}
                style={{ backgroundColor: c, boxShadow: c === '#ffffff' ? 'inset 0 0 0 1px #cbd5e1' : undefined }}
              />
            ))}
          </div>
          <label className="flex items-center justify-between gap-2 text-sm text-[var(--color-text-soft)] px-1">
            Personalizado
            <input
              type="color"
              value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#1a1a1a'}
              onChange={(e) => onChange(e.target.value)}
              className="w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 rounded cursor-pointer border border-[var(--color-gray-border)] bg-transparent"
            />
          </label>
        </div>
      )}
    </RibbonPopover>
  );
}
