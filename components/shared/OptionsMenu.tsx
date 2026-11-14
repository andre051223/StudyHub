'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { EllipsisVertical, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface OptionsMenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
}

interface Props {
  /** Nombre accesible del botón, p. ej. «Opciones de Cálculo II». */
  label: string;
  items: OptionsMenuItem[];
  /** Clases extra del botón (p. ej. para mostrarlo solo al pasar el ratón). */
  buttonClassName?: string;
  align?: 'left' | 'right';
}

/**
 * Menú contextual «⋮». Se cierra con Escape, al hacer clic fuera o al elegir
 * una opción; las flechas recorren las opciones.
 */
export function OptionsMenu({ label, items, buttonClassName, align = 'right' }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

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
    rootRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function onMenuKey(e: React.KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const buttons = Array.from(
      rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? index + 1 : index - 1;
    buttons[(next + buttons.length) % buttons.length]?.focus();
  }

  return (
    <div ref={rootRef} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          setOpen((v) => !v);
        }}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={cn(
          'w-9 h-9 rounded-lg flex items-center justify-center text-[var(--color-gray-mid)] hover:bg-[var(--color-gray-light)] hover:text-[var(--color-text)] transition-colors',
          buttonClassName
        )}
      >
        <EllipsisVertical size={16} />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          onKeyDown={onMenuKey}
          className={cn(
            'absolute top-full mt-1 min-w-44 bg-[var(--color-surface)] rounded-lg shadow-[var(--shadow-card-hover)] border border-[var(--color-gray-border)] z-30 py-1',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {items.map(({ label: itemLabel, icon: Icon, onSelect, danger }) => (
            <button
              key={itemLabel}
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.preventDefault();
                setOpen(false);
                onSelect();
              }}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors',
                danger
                  ? 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15'
                  : 'text-[var(--color-text)] hover:bg-[var(--color-gray-light)]'
              )}
            >
              {Icon && <Icon size={14} />}
              {itemLabel}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
