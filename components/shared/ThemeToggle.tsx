'use client';

import { useEffect } from 'react';
import { Sun, Moon } from 'lucide-react';
import { readPreference, THEME_PREFERENCE, useTheme } from '@/hooks/useHtmlPreference';
import { cn } from '@/lib/utils';

interface Props {
  /**
   * `icon`: botón cuadrado (barra móvil). `row`: fila con icono y texto, con
   * la misma forma que los enlaces de la barra lateral.
   */
  variant?: 'icon' | 'row';
  className?: string;
}

export function ThemeToggle({ variant = 'icon', className }: Props) {
  // El valor sale de `useSyncExternalStore` (ver hooks/useHtmlPreference.ts):
  // el servidor y el primer render del cliente dan 'light' y el cliente se
  // corrige después, así que el HTML servido coincide y no se descarta el
  // data-theme que fijó el script anti-FOUC.
  const [theme, setTheme] = useTheme();

  // Reaplica el atributo por si otra parte de la página provocó una
  // regeneración de hidratación que lo haya borrado de <html>.
  useEffect(() => {
    document.documentElement.dataset.theme = readPreference(THEME_PREFERENCE);
  }, []);

  const isDark = theme === 'dark';
  const label = isDark ? 'Modo claro' : 'Modo oscuro';
  const Icon = isDark ? Sun : Moon;

  if (variant === 'row') {
    return (
      <button
        type="button"
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
        aria-label={isDark ? 'Activar modo claro' : 'Activar modo oscuro'}
        title={label}
        className={cn('sidebar-item', className)}
      >
        <Icon size={18} strokeWidth={2.25} aria-hidden className="shrink-0" />
        <span className="sidebar-label">{label}</span>
        <span className="sidebar-tip" aria-hidden>{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Activar modo claro' : 'Activar modo oscuro'}
      title={label}
      className={cn(
        'flex items-center justify-center w-9 h-9 rounded-lg text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] hover:text-[var(--color-text)] transition-colors',
        className
      )}
    >
      <Icon size={18} strokeWidth={2.25} />
    </button>
  );
}
