'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Pause, PictureInPicture2, Play, Square } from 'lucide-react';
import { formatDuration } from '@/lib/utils';
import { useTimer, useTimerClock } from './TimerProvider';

const iconButton =
  'flex items-center justify-center w-8 h-8 rounded-lg text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] hover:text-[var(--color-text)] transition-colors';

/**
 * Reloj compacto para las páginas distintas de /timer.
 *
 * El reloj sigue corriendo al navegar (vive en `TimerProvider`), así que hace
 * falta verlo y controlarlo desde cualquier sitio: si no, el usuario no sabría
 * que hay una sesión en marcha. Solo aparece con una sesión en curso.
 */
export function TimerIndicator() {
  const pathname = usePathname();
  const { state, modeLabel, pipOpen, openPiP, pause, resume, stop } = useTimer();
  const secondsLeft = useTimerClock();

  if (!state.isRunning || pathname.startsWith('/timer')) return null;

  return (
    <div
      role="region"
      aria-label="Sesión de estudio en curso"
      className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-2xl border border-[var(--color-gray-border)] bg-[var(--color-surface)] py-2 pl-3 pr-2 shadow-[var(--shadow-card)] md:left-[calc(var(--sidebar-width)+1.5rem)] transition-[left] duration-200 ease-out"
    >
      <Link
        href="/timer"
        title="Abrir Tiempo de estudio"
        className="flex items-center gap-2.5 min-w-0 rounded-lg pr-1"
      >
        <span
          aria-hidden
          className={`w-2 h-2 flex-shrink-0 rounded-full bg-[var(--color-primary)] ${
            !state.isPaused ? 'animate-pulse' : ''
          }`}
        />
        <span className="flex flex-col leading-tight">
          <span className="text-[11px] font-medium text-[var(--color-text-soft)] truncate">
            {state.isPaused ? `${modeLabel} · en pausa` : modeLabel}
          </span>
          <span className="text-lg font-bold tabular-nums text-[var(--color-text)]">
            {formatDuration(secondsLeft)}
          </span>
        </span>
      </Link>

      <div className="flex items-center gap-1">
        {state.isPaused ? (
          <button onClick={resume} aria-label="Reanudar" title="Reanudar" className={iconButton}>
            <Play size={16} />
          </button>
        ) : (
          <button onClick={pause} aria-label="Pausar" title="Pausar" className={iconButton}>
            <Pause size={16} />
          </button>
        )}
        <button
          onClick={stop}
          aria-label="Detener"
          title="Detener"
          className={`${iconButton} hover:!text-red-600 dark:hover:!text-red-400`}
        >
          <Square size={15} />
        </button>
        {!pipOpen && (
          <button
            onClick={openPiP}
            aria-label="Ventana flotante"
            title="Ventana flotante"
            className={iconButton}
          >
            <PictureInPicture2 size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
