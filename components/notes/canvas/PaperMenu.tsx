'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, StickyNote } from 'lucide-react';
import type { PaperType } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PaperSwatch } from '../PaperSwatch';
import { PAPER_COLORS, PAPER_COLOR_LABELS, PAPER_LABELS, PAPER_PALETTE, PAPER_TYPES, type PaperColor } from '../paper';

interface Props {
  paperType: PaperType;
  paperSpacing: number;
  paperColor: PaperColor;
  margin: boolean;
  onChangePaper: (patch: { paper_type?: PaperType; paper_spacing?: number }) => void;
  onChangeColor: (color: PaperColor) => void;
  onChangeMargin: (margin: boolean) => void;
}

/** Papel de la página: tipo, separación, color y margen. Se cambia en cualquier momento. */
export function PaperMenu({ paperType, paperSpacing, paperColor, margin, onChangePaper, onChangeColor, onChangeMargin }: Props) {
  const [open, setOpen] = useState(false);
  const [spacing, setSpacing] = useState(paperSpacing);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-1.5 h-9 pointer-coarse:h-11 px-3 rounded-lg text-sm text-[var(--color-text-soft)] border border-[var(--color-gray-border)] hover:bg-[var(--color-gray-light)]"
      >
        <StickyNote size={15} />
        <span className="hidden sm:inline">Papel: {PAPER_LABELS[paperType]}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Papel de la página"
          className="absolute right-0 top-full mt-1 z-40 w-80 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card-hover)] p-3 space-y-4"
        >
          <div>
            <p className="text-eyebrow mb-2">Tipo</p>
            <div className="grid grid-cols-4 gap-1">
              {PAPER_TYPES.map((type) => (
                <PaperSwatch key={type} type={type} size="sm" selected={paperType === type} onSelect={() => onChangePaper({ paper_type: type })} />
              ))}
            </div>
          </div>

          {paperType !== 'blank' && (
            <label className="block text-sm text-[var(--color-text)]">
              Separación: <span className="tabular-nums">{spacing}</span>
              <input
                type="range"
                min={16}
                max={64}
                step={2}
                value={spacing}
                onChange={(e) => setSpacing(Number(e.target.value))}
                // Se guarda al soltar, no en cada paso del deslizador.
                onPointerUp={() => spacing !== paperSpacing && onChangePaper({ paper_spacing: spacing })}
                onKeyUp={() => spacing !== paperSpacing && onChangePaper({ paper_spacing: spacing })}
                className="w-full accent-[var(--color-primary)]"
              />
            </label>
          )}

          <div>
            <p className="text-eyebrow mb-2">Color del papel</p>
            <div className="flex gap-2" role="radiogroup" aria-label="Color del papel">
              {PAPER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={paperColor === c}
                  onClick={() => onChangeColor(c)}
                  className={cn(
                    'flex-1 flex flex-col items-center gap-1 rounded-lg p-2 border-2 text-xs text-[var(--color-text)]',
                    paperColor === c ? 'border-[var(--color-primary)]' : 'border-transparent hover:bg-[var(--color-gray-light)]'
                  )}
                >
                  <span
                    className="w-8 h-8 rounded border border-[var(--color-gray-border)]"
                    style={{ backgroundColor: PAPER_PALETTE[c].background }}
                    aria-hidden
                  />
                  {PAPER_COLOR_LABELS[c]}
                </button>
              ))}
            </div>
          </div>

          {paperType === 'ruled' && (
            <label className="flex items-center gap-2 text-sm text-[var(--color-text)]">
              <input
                type="checkbox"
                checked={margin}
                onChange={(e) => onChangeMargin(e.target.checked)}
                className="accent-[var(--color-primary)]"
              />
              Margen rojo
            </label>
          )}
          <p className="text-meta">El color del papel y el margen se recuerdan en este dispositivo.</p>
        </div>
      )}
    </div>
  );
}
