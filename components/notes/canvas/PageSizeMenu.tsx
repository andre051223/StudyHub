'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRightToLine, ChevronDown, Expand } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DEFAULT_PAGE_HEIGHT, MAX_PAGE_HEIGHT, MIN_PAGE_WIDTH } from '@/lib/ink/points';
import type { PageAxis, PageSize } from '@/lib/ink/page';

interface Props {
  size: PageSize;
  canExpandRight: boolean;
  canExpandDown: boolean;
  onExpand: (axis: PageAxis) => void;
}

const sheets = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });

/** Tamaño de la hoja en hojas de 960 × 1358: «1,5 × 2». */
export function formatSheetSize(size: PageSize): string {
  return `${sheets.format(size.width / MIN_PAGE_WIDTH)} × ${sheets.format(size.height / DEFAULT_PAGE_HEIGHT)}`;
}

/**
 * Botón «Ampliar hoja»: una hoja más hacia la derecha (+960) o hacia abajo
 * (+1358), hasta 5 hojas por eje. Además la hoja crece sola al dibujar cerca
 * del borde (lib/ink/page.ts). El menú se queda abierto tras ampliar, así se
 * puede ampliar varias veces seguidas viendo el tamaño.
 */
export function PageSizeMenu({ size, canExpandRight, canExpandDown, onExpand }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const id = useId();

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

  const downReason =
    size.height > MAX_PAGE_HEIGHT ? 'Esta hoja ya supera el alto máximo de 5 hojas' : 'La hoja ya tiene el alto máximo de 5 hojas';

  return (
    <div ref={rootRef} className="relative" data-ink-ui>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? `${id}-menu` : undefined}
        title="Ampliar hoja"
        className="inline-flex items-center gap-1.5 h-9 pointer-coarse:h-11 px-3 pointer-coarse:min-w-11 rounded-lg text-sm text-[var(--color-text-soft)] border border-[var(--color-gray-border)] hover:bg-[var(--color-gray-light)]"
      >
        <Expand size={15} />
        <span className="hidden sm:inline">Ampliar hoja</span>
        <span className="sr-only sm:hidden">Ampliar hoja</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div
          id={`${id}-menu`}
          role="menu"
          aria-label="Ampliar hoja"
          className="absolute right-0 top-full mt-1 z-40 w-72 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card-hover)] p-2 space-y-1"
        >
          <p className="px-2 pt-1 pb-2 text-meta">
            Tamaño: <span className="tabular-nums">{formatSheetSize(size)}</span> hojas
          </p>
          <ExpandItem
            icon={<ArrowRightToLine size={16} />}
            label="Ampliar a la derecha"
            disabled={!canExpandRight}
            reason="La hoja ya tiene el ancho máximo de 5 hojas"
            onClick={() => onExpand('right')}
          />
          <ExpandItem
            icon={<ArrowDownToLine size={16} />}
            label="Ampliar hacia abajo"
            disabled={!canExpandDown}
            reason={downReason}
            onClick={() => onExpand('down')}
          />
        </div>
      )}
    </div>
  );
}

function ExpandItem({
  icon,
  label,
  disabled,
  reason,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  disabled: boolean;
  reason: string;
  onClick: () => void;
}) {
  const reasonId = useId();
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      aria-describedby={disabled ? reasonId : undefined}
      className={cn(
        'w-full flex items-start gap-2 rounded-md px-2 py-2 min-h-9 pointer-coarse:min-h-11 text-left text-sm text-[var(--color-text)]',
        disabled ? 'cursor-not-allowed' : 'hover:bg-[var(--color-gray-light)]'
      )}
    >
      <span className={cn('mt-0.5 shrink-0', disabled ? 'text-[var(--color-gray-mid)]' : 'text-[var(--color-primary)]')}>{icon}</span>
      <span className="flex flex-col">
        <span className={cn(disabled && 'text-[var(--color-gray-mid)]')}>{label}</span>
        {disabled && (
          <span id={reasonId} className="text-xs text-[var(--color-gray-mid)]">
            {reason}
          </span>
        )}
      </span>
    </button>
  );
}
