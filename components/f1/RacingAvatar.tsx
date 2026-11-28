import type { F1TeamSlug } from '@/lib/f1/teams';
import { cn } from '@/lib/utils';
import { TeamLogo } from './TeamLogo';

/**
 * Avatar del usuario al estilo de los rótulos de piloto: su número en
 * Titillium Web 900 inclinado sobre el acento, y el logo de su equipo en un
 * sello pequeño. Sin número, muestra las iniciales como siempre.
 *
 * Usa el acento actual de la página (`--color-primary`), que ya es el del
 * equipo favorito; en el perfil, durante la vista previa, también.
 */

const SIZES = {
  sm: { box: 32, text: 'text-sm', initials: 'text-xs', badge: 16 },
  md: { box: 40, text: 'text-lg', initials: 'text-sm', badge: 18 },
  lg: { box: 72, text: 'text-3xl', initials: 'text-2xl', badge: 28 },
} as const;

interface Props {
  racingNumber: number | null;
  team: F1TeamSlug | null;
  initials: string;
  size?: keyof typeof SIZES;
  className?: string;
}

export function RacingAvatar({ racingNumber, team, initials, size = 'sm', className }: Props) {
  const s = SIZES[size];
  return (
    <span
      className={cn('relative inline-flex shrink-0', className)}
      style={{ width: s.box, height: s.box }}
      aria-hidden
    >
      <span className="w-full h-full rounded-full bg-[var(--color-primary)] text-[var(--color-on-primary)] flex items-center justify-center overflow-hidden">
        {racingNumber ? (
          <span className={cn('font-display font-black leading-none tabular-nums -skew-x-8', s.text)}>
            {racingNumber}
          </span>
        ) : (
          <span className={cn('font-display font-bold leading-none', s.initials)}>{initials}</span>
        )}
      </span>
      {team && (
        <TeamLogo
          slug={team}
          size={s.badge}
          plate
          className="absolute -bottom-0.5 -right-1 rounded-full! ring-2 ring-[var(--color-surface)] shadow-sm"
        />
      )}
    </span>
  );
}
