'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Botón de la cinta: 36 px con ratón, 44 px con pantalla táctil o lápiz. */
export const BTN =
  'inline-flex items-center justify-center shrink-0 rounded-lg h-9 min-w-9 pointer-coarse:h-11 pointer-coarse:min-w-11 transition-colors disabled:opacity-40 disabled:pointer-events-none';

/** Lista desplegable de la cinta, con la misma altura que los botones. */
export const SELECT =
  'h-9 pointer-coarse:h-11 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-sm text-[var(--color-text)] px-2 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]';

const IDLE = 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]';
const ON = 'bg-[var(--color-primary)] text-[var(--color-on-primary)]';

/**
 * Evita que pulsar un botón le quite el foco al editor: sin esto, en tablet
 * el teclado en pantalla se cierra en cada clic y la selección parpadea.
 */
export const keepFocus = (e: React.MouseEvent) => e.preventDefault();

interface RibbonButtonProps {
  label: string;
  /** Atajo que se muestra en el título, p. ej. «Ctrl+B». */
  shortcut?: string;
  onClick: () => void;
  /** Botón de alternar (negrita, alineación…): expone aria-pressed. */
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function RibbonButton({ label, shortcut, onClick, active, disabled, children, className }: RibbonButtonProps) {
  const title = shortcut ? `${label} (${shortcut})` : label;
  return (
    <button
      type="button"
      onMouseDown={keepFocus}
      onClick={onClick}
      disabled={disabled}
      aria-label={title}
      aria-pressed={active === undefined ? undefined : active}
      title={title}
      className={cn(BTN, active ? ON : IDLE, className)}
    >
      {children}
    </button>
  );
}

export function Divider() {
  return <span aria-hidden className="w-px h-6 bg-[var(--color-gray-border)] shrink-0" />;
}

/** Grupo de controles que no se parte al envolver la cinta. */
export function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-0.5 shrink-0">
      {children}
    </div>
  );
}

interface PopoverProps {
  label: string;
  /** Contenido del botón que abre el menú. */
  trigger: React.ReactNode;
  /** Menú; recibe `close` para cerrarse al elegir. */
  children: (close: () => void) => React.ReactNode;
  active?: boolean;
  width?: number;
  /** Sin flecha, para disparadores que ya son un icono completo. */
  bare?: boolean;
}

/**
 * Botón con menú emergente. El menú usa posición fija calculada desde el
 * botón: la cinta se desplaza en horizontal (`overflow-x: auto`), y un menú
 * con posición absoluta quedaría recortado dentro de ella. Si no cabe debajo
 * (barra fijada abajo), se abre hacia arriba. Se cierra con Escape, al pulsar
 * fuera o al desplazar la página.
 */
export function RibbonPopover({ label, trigger, children, active, width = 240, bare }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuHeight = menuRef.current?.offsetHeight ?? 280;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = rect.bottom + 4 + menuHeight <= window.innerHeight;
    setPos(below ? { left, top: rect.bottom + 4 } : { left, bottom: window.innerHeight - rect.top + 4 });
  }, [open, width]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        // Con un menú abierto dentro de este (los colores en «Formas»), Esc
        // cierra solo el de dentro.
        if (menuRef.current?.querySelector('[role="dialog"]')) return;
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onScroll(e: Event) {
      if (menuRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    }
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open, close]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onMouseDown={keepFocus}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={cn(BTN, 'gap-0.5 px-1.5', active ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary)]' : IDLE)}
      >
        {trigger}
        {!bare && <ChevronDown size={12} className="opacity-60" />}
      </button>
      {open && (
        <div
          ref={menuRef}
          role="dialog"
          aria-label={label}
          className="fixed z-50 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card-hover)] p-2"
          style={{ ...pos, width }}
        >
          {children(close)}
        </div>
      )}
    </>
  );
}

/** Opción de un menú emergente (lista vertical). */
export function MenuItem({
  onSelect,
  selected,
  children,
}: {
  onSelect: () => void;
  selected?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={keepFocus}
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'w-full flex items-center gap-2 text-left text-sm px-2.5 h-9 pointer-coarse:h-11 rounded-md transition-colors',
        selected ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary)] font-medium' : 'text-[var(--color-text)] hover:bg-[var(--color-gray-light)]'
      )}
    >
      {children}
    </button>
  );
}
