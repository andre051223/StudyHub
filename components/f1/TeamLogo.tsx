import Image from 'next/image';
import {
  siAstonmartin,
  siAudi,
  siCadillac,
  siFerrari,
  siMclaren,
  type SimpleIcon,
} from 'simple-icons';
import { findTeam, type F1TeamSlug } from '@/lib/f1/teams';
import { cn } from '@/lib/utils';

/**
 * Logo oficial de un equipo, venga de simple-icons o de `public/teams/`, con
 * la misma API para los dos orígenes.
 *
 * - `color`: el logo con sus colores. Los de simple-icons son de un solo color
 *   y se pintan en el acento del equipo (con su variante de cada tema, clase
 *   `.team-ink-<slug>`). Los archivos se muestran tal cual; los que tienen
 *   partes oscuras o grises (Haas, Alpine, Racing Bulls) van sobre una placa clara
 *   para que se lean también en modo oscuro.
 * - `mono`: el logo entero en `currentColor`, para ponerlo sobre un fondo del
 *   acento con `--color-on-primary`. A los archivos se les aplica como
 *   máscara, así cualquier SVG queda de un solo color.
 * - `plate`: fuerza la placa clara también en los de simple-icons (el sello
 *   del avatar).
 *
 * Los logos son marcas registradas de sus dueños (ver public/teams/FUENTES.md).
 */

/** Solo se importan estos cinco iconos: simple-icons no se carga entero. */
const ICONS: Record<string, SimpleIcon> = {
  siAstonmartin,
  siAudi,
  siCadillac,
  siFerrari,
  siMclaren,
};

interface Props {
  slug: F1TeamSlug;
  size?: number;
  variant?: 'color' | 'mono';
  plate?: boolean;
  /** Texto alternativo. Sin él, el logo es decorativo (lo nombra el texto de al lado). */
  title?: string;
  className?: string;
}

export function TeamLogo({ slug, size = 24, variant = 'color', plate = false, title, className }: Props) {
  const team = findTeam(slug);
  if (!team) return null;

  const a11y = title ? { role: 'img' as const, 'aria-label': title } : { 'aria-hidden': true as const };
  const box = { width: size, height: size };

  if (team.logo.source === 'simple-icons') {
    const icon = ICONS[team.logo.icon];
    if (!icon) return null;
    const svg = (
      <svg
        viewBox="0 0 24 24"
        width={plate ? Math.round(size * 0.72) : size}
        height={plate ? Math.round(size * 0.72) : size}
        fill="currentColor"
        focusable="false"
        className={cn(variant === 'color' && !plate && `team-ink-${slug}`, !plate && className)}
        style={plate && variant === 'color' ? { color: team.light.accent } : undefined}
        {...(plate ? { 'aria-hidden': true } : a11y)}
      >
        <path d={icon.path} />
      </svg>
    );
    if (!plate) return svg;
    return (
      <span
        className={cn('inline-flex items-center justify-center shrink-0 rounded-[3px] bg-white', className)}
        style={box}
        {...a11y}
      >
        {svg}
      </span>
    );
  }

  const { src, needsLightPlate } = team.logo;

  if (variant === 'mono') {
    const mask = `url(${src}) center / contain no-repeat`;
    return (
      <span
        className={cn('inline-block shrink-0', className)}
        style={{ ...box, backgroundColor: 'currentColor', mask, WebkitMask: mask }}
        {...a11y}
      />
    );
  }

  const img = (
    <Image
      src={src}
      alt={title ?? ''}
      width={size}
      height={size}
      unoptimized
      className="object-contain w-full h-full"
      {...(title ? {} : { 'aria-hidden': true })}
    />
  );

  if (needsLightPlate || plate) {
    return (
      <span
        className={cn('inline-flex items-center justify-center shrink-0 rounded-[3px] bg-white p-[10%]', className)}
        style={box}
      >
        {img}
      </span>
    );
  }

  return (
    <span className={cn('inline-flex shrink-0', className)} style={box}>
      {img}
    </span>
  );
}
