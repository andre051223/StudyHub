import type { PaperType } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PAPER_LABELS, paperBackground } from './paper';

interface Props {
  type: PaperType;
  selected: boolean;
  onSelect: () => void;
  /** Tamaño de la miniatura. */
  size?: 'sm' | 'md';
}

/** Miniatura seleccionable de un tipo de papel. */
export function PaperSwatch({ type, selected, onSelect, size = 'md' }: Props) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'flex flex-col items-center gap-1.5 rounded-lg p-1.5 border-2 transition-colors',
        selected
          ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)]'
          : 'border-transparent hover:bg-[var(--color-gray-light)]'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'block rounded-md border border-[var(--color-gray-border)] shadow-sm',
          size === 'md' ? 'w-20 h-24' : 'w-14 h-16'
        )}
        style={paperBackground(type, size === 'md' ? 10 : 8)}
      />
      <span className="text-xs text-[var(--color-text)]">{PAPER_LABELS[type]}</span>
    </button>
  );
}
