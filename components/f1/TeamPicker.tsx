'use client';

import { useRef } from 'react';
import { Ban } from 'lucide-react';
import { F1_TEAMS, type F1TeamSlug } from '@/lib/f1/teams';
import { cn } from '@/lib/utils';
import { TeamLogo } from './TeamLogo';

/**
 * Selector del equipo favorito: tarjetas con el logo y el nombre de los 11
 * equipos, más «Sin equipo». `radiogroup` con flechas; como el número de
 * columnas cambia con el ancho, todas las flechas avanzan o retroceden de uno
 * en uno.
 *
 * La tarjeta elegida usa `--color-primary`: mientras se elige, el perfil
 * aplica el acento del equipo a toda la página (vista previa), así que su
 * borde y su fondo ya son los del equipo.
 */

const OPTIONS: (F1TeamSlug | null)[] = [null, ...F1_TEAMS.map((t) => t.slug)];

interface Props {
  value: F1TeamSlug | null;
  onChange: (value: F1TeamSlug | null) => void;
  labelledBy: string;
}

export function TeamPicker({ value, onChange, labelledBy }: Props) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, OPTIONS.indexOf(value));

  function select(index: number) {
    const wrapped = (index + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[wrapped]);
    refs.current[wrapped]?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent, index: number) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      select(index + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      select(index - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      select(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      select(OPTIONS.length - 1);
    }
  }

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {OPTIONS.map((slug, index) => {
        const team = F1_TEAMS.find((t) => t.slug === slug);
        const selected = value === slug;
        return (
          <button
            key={slug ?? 'none'}
            ref={(el) => { refs.current[index] = el; }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selectedIndex === index ? 0 : -1}
            onClick={() => select(index)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              'flex items-center gap-3 min-h-14 px-3 py-2 rounded-[var(--radius-md)] border-2 text-left transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]',
              selected
                ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)]'
                : 'border-[var(--color-gray-border)] hover:border-[var(--color-gray-mid)]'
            )}
          >
            <span className="flex items-center justify-center w-9 h-9 shrink-0">
              {team ? (
                <TeamLogo slug={team.slug} size={32} />
              ) : (
                <Ban size={22} strokeWidth={2.25} className="text-[var(--color-gray-mid)]" aria-hidden />
              )}
            </span>
            <span className="font-display font-semibold text-sm leading-tight text-[var(--color-text)]">
              {team ? team.name : 'Sin equipo'}
            </span>
          </button>
        );
      })}
    </div>
  );
}
