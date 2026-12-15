'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CircleCheck,
  Eye,
  Footprints,
  GlassWater,
  Hand,
  MoveHorizontal,
  PersonStanding,
  RefreshCw,
  Shuffle,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { breakSecondsLeft, type ActiveBreakExercise, type ExerciseIcon } from '@/lib/active-break';
import { createTickWorker } from '@/lib/tick-worker';
import { formatDuration } from '@/lib/utils';
import { Modal } from '@/components/shared/Modal';

const ICONS: Record<ExerciseIcon, LucideIcon> = {
  MoveHorizontal,
  RefreshCw,
  Hand,
  PersonStanding,
  Footprints,
  GlassWater,
  Eye,
  Wind,
};

/** Si el final de la pausa se detecta más tarde que esto, la campana ya no avisa de nada. */
const LATE_BELL_MS = 60_000;

const BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm pointer-coarse:min-h-11 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-[var(--color-surface)]';
const PRIMARY = `${BUTTON} font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] hover:bg-[var(--color-primary-dark)]`;
const SECONDARY = `${BUTTON} font-medium border border-[var(--color-gray-border)] text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]`;

type Phase = 'offer' | 'running' | 'done';

const TITLES: Record<Phase, string> = {
  offer: 'Hora de una pausa activa',
  running: 'Pausa activa',
  done: '¡Pausa completada!',
};

interface Props {
  minutes: number;
  exercise: ActiveBreakExercise;
  onAnotherExercise: () => void;
  /** Campana al llegar a cero (respeta el ajuste de sonido). */
  onBell: () => void;
  onClose: () => void;
}

/**
 * Alerta de pausa activa: propuesta → en curso → completada.
 *
 * La monta `TimerProvider` al terminar 45 min de «Trabajo profundo» o una
 * tanda de Pomodoro. Es independiente del reloj: ni lo para ni lo arranca, y
 * no guarda nada. No se cierra sola ni con un clic fuera; Esc y la X equivalen
 * a «Omitir».
 */
export function ActiveBreakModal({ minutes, exercise, onAnotherExercise, onBell, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>('offer');
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(minutes * 60);
  const bodyRef = useRef<HTMLDivElement>(null);

  const onBellRef = useRef(onBell);
  useEffect(() => {
    onBellRef.current = onBell;
  });

  // El foco va al contenido y no a un botón: el modal puede aparecer mientras
  // se escribe en una nota, y con el foco en la X el siguiente espacio o Intro
  // lo cerraría sin querer. También evita perder el foco al cambiar de estado.
  useEffect(() => {
    bodyRef.current?.focus();
  }, [phase]);

  // Cuenta atrás por marcas de tiempo; el latido solo refresca lo que se ve.
  useEffect(() => {
    if (phase !== 'running' || endsAt === null) return;
    const end = endsAt;
    let finished = false;
    function tick() {
      if (finished) return;
      const now = Date.now();
      const left = breakSecondsLeft(end, now);
      setSecondsLeft(left);
      if (left > 0) return;
      finished = true;
      setPhase('done');
      if (now - end <= LATE_BELL_MS) onBellRef.current();
    }
    const worker = createTickWorker(500);
    let interval: ReturnType<typeof setInterval> | null = null;
    if (worker) worker.onmessage = tick;
    else interval = setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => {
      worker?.terminate();
      if (interval) clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [phase, endsAt]);

  function start() {
    setSecondsLeft(minutes * 60);
    setEndsAt(Date.now() + minutes * 60_000);
    setPhase('running');
  }

  const Icon = ICONS[exercise.icon];

  return (
    <Modal open onClose={onClose} title={TITLES[phase]} size="md" closeOnBackdrop={false}>
      <div ref={bodyRef} tabIndex={-1} className="px-6 py-5 outline-none">
        {phase === 'done' ? (
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <CircleCheck size={40} aria-hidden className="text-[var(--color-primary)]" />
            <p className="text-sm text-[var(--color-text-soft)]">Buen trabajo. Tu cuerpo y tu concentración lo agradecen.</p>
          </div>
        ) : (
          <>
            {phase === 'running' ? (
              <p role="timer" aria-label="Tiempo de pausa restante" className="figure-display mb-4 text-center text-5xl text-[var(--color-text)]">
                {formatDuration(secondsLeft)}
              </p>
            ) : (
              <p className="mb-4 text-sm text-[var(--color-text-soft)]">
                Terminaste un buen tramo de estudio. Tómate {minutes} minutos para moverte antes de seguir.
              </p>
            )}
            <div aria-live="polite" className="flex items-start gap-3 rounded-xl bg-[var(--color-gray-light)] p-4">
              <span
                aria-hidden
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
              >
                <Icon size={22} strokeWidth={2.25} />
              </span>
              <div className="min-w-0">
                <p className="font-medium text-[var(--color-text)]">{exercise.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-[var(--color-text-soft)]">{exercise.instruction}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onAnotherExercise}
              className={`${BUTTON} mt-2 px-2 font-medium text-[var(--color-text-soft)] hover:text-[var(--color-text)]`}
            >
              <Shuffle size={15} aria-hidden /> Otro ejercicio
            </button>
          </>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {phase === 'offer' && (
            <>
              <button type="button" onClick={onClose} className={SECONDARY}>
                Omitir
              </button>
              <button type="button" onClick={start} className={PRIMARY}>
                Empezar pausa
              </button>
            </>
          )}
          {phase === 'running' && (
            <button type="button" onClick={onClose} className={SECONDARY}>
              Terminar
            </button>
          )}
          {phase === 'done' && (
            <button type="button" onClick={onClose} className={PRIMARY}>
              Volver a estudiar
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
