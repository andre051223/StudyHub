'use client';

import { Coffee, Pause, Play, SkipForward, Square, X } from 'lucide-react';
import { formatDuration } from '@/lib/utils';

interface Props {
  secondsLeft: number;
  phaseLabel: string;
  isRunning: boolean;
  isPaused: boolean;
  /** La fase en curso es un descanso del Pomodoro (el punto se pinta en gris). */
  isRest: boolean;
  /** Bloque Pomodoro terminado, a la espera de arrancar el descanso. */
  awaitingBreak: boolean;
  /** Descanso terminado, a la espera de arrancar el siguiente bloque. */
  awaitingFocus: boolean;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onStart: () => void;
  onSkip: () => void;
  /** Texto del botón de arranque (p. ej. "Iniciar bloque 3" en el Pomodoro). */
  startLabel?: string;
}

// La ventana flotante no carga Tailwind, así que replica a mano el diseño de
// `TimerIndicator` (punto de estado, etiqueta, reloj y botones de icono). Los
// colores salen de las variables CSS inyectadas en la ventana PiP (ver
// TimerProvider.openPiP), con fallback al tema claro, y los tamaños escalan con
// la ventana al redimensionarla.
const css = `
  .mt-root {
    display: flex; align-items: center; justify-content: space-between;
    gap: clamp(8px, 3vw, 20px); box-sizing: border-box; width: 100%; height: 100%;
    padding: clamp(6px, 4vmin, 16px) clamp(10px, 4vw, 24px); overflow: hidden; user-select: none;
    background: var(--color-surface, #ffffff); color: var(--color-text, #1a1a1a);
    font-family: system-ui, sans-serif;
  }
  .mt-info {
    display: flex; align-items: center; gap: clamp(8px, 3vw, 16px);
    flex: 1 1 auto; min-width: 0;
  }
  .mt-dot {
    flex-shrink: 0; width: clamp(8px, 2.6vw, 12px); height: clamp(8px, 2.6vw, 12px);
    border-radius: 9999px; background: var(--color-primary, #67b31f);
  }
  .mt-dot.rest { background: var(--color-gray-mid, #6c757d); }
  .mt-dot.pulse { animation: mt-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite; }
  @keyframes mt-pulse { 50% { opacity: 0.5; } }
  .mt-text { display: flex; flex-direction: column; line-height: 1.15; min-width: 0; }
  .mt-label {
    font-size: clamp(13px, min(4.2vw, 13vh), 18px); font-weight: 500;
    color: var(--color-text-soft, #444444);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .mt-time {
    font-size: clamp(24px, min(11vw, 40vh), 72px); font-weight: 700;
    font-variant-numeric: tabular-nums; line-height: 1.05; white-space: nowrap;
  }
  .mt-actions { display: flex; flex-shrink: 0; align-items: center; gap: clamp(4px, 1.5vw, 8px); }
  .mt-icon, .mt-btn {
    display: flex; align-items: center; justify-content: center;
    height: clamp(32px, min(10vw, 28vh), 44px); border-radius: 8px;
    cursor: pointer; font-family: inherit; transition: background-color 0.15s, color 0.15s;
  }
  .mt-icon {
    width: clamp(32px, min(10vw, 28vh), 44px); padding: 0;
    background: transparent; border: none; color: var(--color-text-soft, #444444);
  }
  .mt-icon:hover { background: var(--color-gray-light, #f8f9fa); color: var(--color-text, #1a1a1a); }
  .mt-icon.danger:hover { color: #dc2626; }
  [data-theme='dark'] .mt-icon.danger:hover { color: #f87171; }
  .mt-icon svg { width: 52%; height: 52%; }
  .mt-btn {
    gap: 6px; padding: 0 clamp(10px, 3vw, 14px); white-space: nowrap;
    font-size: clamp(13px, 3.8vw, 16px); font-weight: 600;
  }
  .mt-btn svg { width: 1.1em; height: 1.1em; }
  .mt-btn.primary {
    background: var(--color-primary, #67b31f); border: 1px solid transparent; color: var(--color-on-primary, #ffffff);
  }
  .mt-btn.primary:hover { background: var(--color-primary-dark, #5a9e1b); }
`;

export function MiniTimer({
  secondsLeft,
  phaseLabel,
  isRunning,
  isPaused,
  isRest,
  awaitingBreak,
  awaitingFocus,
  onPause,
  onResume,
  onStop,
  onStart,
  onSkip,
  startLabel = 'Iniciar',
}: Props) {
  const label = awaitingBreak ? 'Bloque completado' : isPaused ? `${phaseLabel} · en pausa` : phaseLabel;

  return (
    <div className="mt-root" role="region" aria-label="Sesión de estudio en curso">
      <style>{css}</style>

      <div className="mt-info">
        <span
          aria-hidden
          className={`mt-dot${isRest ? ' rest' : ''}${isRunning && !isPaused ? ' pulse' : ''}`}
        />
        <span className="mt-text">
          <span className="mt-label" title={label}>{label}</span>
          <span className="mt-time">{formatDuration(secondsLeft)}</span>
        </span>
      </div>

      <div className="mt-actions">
        {isRunning ? (
          <>
            {isPaused ? (
              <button onClick={onResume} aria-label="Reanudar" title="Reanudar" className="mt-icon">
                <Play />
              </button>
            ) : (
              <button onClick={onPause} aria-label="Pausar" title="Pausar" className="mt-icon">
                <Pause />
              </button>
            )}
            <button onClick={onStop} aria-label="Detener" title="Detener" className="mt-icon danger">
              <Square />
            </button>
          </>
        ) : awaitingBreak ? (
          <>
            <button onClick={onStart} className="mt-btn primary">
              <Coffee />
              Descansar
            </button>
            {/* Solo icono: con el texto la ventana tendría que ser bastante más ancha. */}
            <button
              onClick={onSkip}
              aria-label="Siguiente bloque"
              title="Siguiente bloque"
              className="mt-icon"
            >
              <SkipForward />
            </button>
          </>
        ) : (
          <>
            <button onClick={onStart} className="mt-btn primary">
              <Play />
              {startLabel}
            </button>
            {awaitingFocus && (
              <button
                onClick={onStop}
                aria-label="Terminar la tanda"
                title="Terminar la tanda"
                className="mt-icon"
              >
                <X />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
