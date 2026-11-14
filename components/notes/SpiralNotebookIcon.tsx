import { useId } from 'react';

interface Props {
  color: string;
  /** Ancho en px; el alto mantiene la proporción de un cuaderno (4:5). */
  size?: number;
  className?: string;
}

const RINGS = 8;

/**
 * Icono de cuaderno argollado: tapa del color del cuaderno, hojas asomando
 * por el borde y argollas metálicas en el lomo izquierdo.
 *
 * Decorativo (`aria-hidden`): el nombre del cuaderno siempre va al lado.
 */
export function SpiralNotebookIcon({ color, size = 96, className }: Props) {
  const id = useId().replace(/:/g, '');
  const metal = `metal-${id}`;
  const shade = `shade-${id}`;

  return (
    <svg
      viewBox="0 0 120 150"
      width={size}
      height={(size * 150) / 120}
      className={className}
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="0.45" stopColor="#cbd5e1" />
          <stop offset="0.55" stopColor="#94a3b8" />
          <stop offset="1" stopColor="#e2e8f0" />
        </linearGradient>
        <linearGradient id={shade} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="0.6" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.12" />
        </linearGradient>
      </defs>

      {/* Hojas */}
      <rect x="24" y="9" width="92" height="137" rx="7" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
      <rect x="21" y="7" width="92" height="137" rx="7" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />

      {/* Tapa */}
      <rect x="18" y="4" width="92" height="138" rx="7" fill={color} />
      <rect x="18" y="4" width="92" height="138" rx="7" fill={`url(#${shade})`} />
      {/* Franja del lomo */}
      <rect x="18" y="4" width="16" height="138" rx="7" fill="#000000" opacity="0.16" />

      {/* Etiqueta */}
      <rect x="46" y="28" width="50" height="26" rx="3" fill="#ffffff" opacity="0.9" />
      <rect x="52" y="35" width="38" height="2.5" rx="1.25" fill="#94a3b8" opacity="0.7" />
      <rect x="52" y="42" width="28" height="2.5" rx="1.25" fill="#94a3b8" opacity="0.5" />

      {/* Argollas */}
      {Array.from({ length: RINGS }, (_, i) => {
        const y = 16 + i * 16.5;
        return (
          <g key={i}>
            <circle cx="27" cy={y} r="2.6" fill="#000000" opacity="0.35" />
            <rect x="6" y={y - 3} width="24" height="6" rx="3" fill={`url(#${metal})`} stroke="#64748b" strokeWidth="0.6" />
          </g>
        );
      })}
    </svg>
  );
}
