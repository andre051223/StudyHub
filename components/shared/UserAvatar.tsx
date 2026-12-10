import { cn } from '@/lib/utils';

const SIZES = {
  sm: { box: 32, text: 'text-xs' },
  md: { box: 40, text: 'text-sm' },
  lg: { box: 64, text: 'text-2xl' },
} as const;

interface Props {
  /** Iniciales ya calculadas (`initialsOf` de lib/utils.ts). */
  initials: string;
  size?: keyof typeof SIZES;
  className?: string;
}

/**
 * Avatar del usuario: sus iniciales sobre el color de marca. Lo usan la barra
 * lateral, su menú, el panel móvil y el perfil. Es decorativo (`aria-hidden`):
 * el nombre siempre aparece como texto a su lado.
 */
export function UserAvatar({ initials, size = 'sm', className }: Props) {
  const s = SIZES[size];
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-[var(--color-on-primary)] font-bold leading-none',
        s.text,
        className
      )}
      style={{ width: s.box, height: s.box }}
    >
      {initials}
    </span>
  );
}
