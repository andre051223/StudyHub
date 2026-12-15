/**
 * Pausa activa: cuándo se ofrece, con qué ejercicio y cuánto dura.
 *
 * Funciones puras (tests en `active-break.test.ts`). Las usan `TimerProvider`
 * (que abre el modal), `ActiveBreakModal` y `hooks/useActiveBreakPreference.ts`.
 * La pausa no es estudio: no se guarda como sesión ni toca las estadísticas.
 */
import type { TimerMode } from './types';

/** Duración programada de «Trabajo profundo» que da derecho a la pausa. */
export const ACTIVE_BREAK_DEEP_WORK_MINUTES = 45;

export const MIN_BREAK_MINUTES = 2;
export const MAX_BREAK_MINUTES = 10;
export const DEFAULT_BREAK_MINUTES = 5;

/** Nombres de iconos de lucide-react (los resuelve ActiveBreakModal). */
export type ExerciseIcon =
  | 'MoveHorizontal'
  | 'RefreshCw'
  | 'Hand'
  | 'PersonStanding'
  | 'Footprints'
  | 'GlassWater'
  | 'Eye'
  | 'Wind';

export interface ActiveBreakExercise {
  id: string;
  title: string;
  instruction: string;
  icon: ExerciseIcon;
}

export const ACTIVE_BREAK_EXERCISES: readonly ActiveBreakExercise[] = [
  {
    id: 'cuello',
    title: 'Estira el cuello',
    instruction: 'Inclina la cabeza hacia un hombro, sin forzar, y aguanta 15 segundos. Repite hacia el otro lado.',
    icon: 'MoveHorizontal',
  },
  {
    id: 'hombros',
    title: 'Gira los hombros',
    instruction: 'Haz 10 círculos lentos hacia atrás y 10 hacia adelante, con los brazos sueltos.',
    icon: 'RefreshCw',
  },
  {
    id: 'manos',
    title: 'Estira muñecas y dedos',
    instruction: 'Extiende un brazo y lleva los dedos hacia ti con la otra mano durante 15 segundos. Cambia de mano.',
    icon: 'Hand',
  },
  {
    id: 'espalda',
    title: 'Ponte de pie y estira la espalda',
    instruction: 'Levántate, entrelaza las manos y sube los brazos todo lo que puedas durante 20 segundos.',
    icon: 'PersonStanding',
  },
  {
    id: 'caminar',
    title: 'Camina un par de minutos',
    instruction: 'Da una vuelta por la casa o el pasillo, a paso tranquilo y sin el celular.',
    icon: 'Footprints',
  },
  {
    id: 'agua',
    title: 'Hidrátate',
    instruction: 'Ve por un vaso de agua y tómalo con calma, lejos de la pantalla.',
    icon: 'GlassWater',
  },
  {
    id: 'vista',
    title: 'Descansa la vista',
    instruction: 'Mira algo que esté a unos 6 metros durante 20 segundos. Es la regla 20-20-20.',
    icon: 'Eye',
  },
  {
    id: 'respirar',
    title: 'Respira profundo',
    instruction: 'Inhala por la nariz contando hasta 4 y exhala despacio contando hasta 6. Repite 5 veces.',
    icon: 'Wind',
  },
];

/**
 * ¿Toca pausa activa al terminar este tramo?
 *
 * - Trabajo profundo: solo con 45 minutos programados.
 * - Pomodoro: al cerrar la tanda, igual que el descanso largo. `cyclesDone`
 *   cuenta ya el bloque que acaba de terminar.
 * - Cronómetro: nunca.
 * - `late` (el final se detectó tarde, con la pestaña dormida): nunca.
 *
 * Solo se llama cuando el tramo llega a su final: detenerlo antes no pasa por aquí.
 */
export function shouldOfferActiveBreak(
  mode: TimerMode,
  plannedMinutes: number,
  cyclesDone: number,
  cyclesBeforeLongBreak: number,
  late: boolean
): boolean {
  if (late) return false;
  if (mode === 'simple') return plannedMinutes === ACTIVE_BREAK_DEEP_WORK_MINUTES;
  if (mode === 'pomodoro') return cyclesDone > 0 && cyclesDone % cyclesBeforeLongBreak === 0;
  return false;
}

/** Ejercicio al azar, distinto del anterior. `random` devuelve un número en [0, 1). */
export function pickExercise(previousId: string | null, random: () => number = Math.random): ActiveBreakExercise {
  const options = ACTIVE_BREAK_EXERCISES.filter((e) => e.id !== previousId);
  return options[Math.min(options.length - 1, Math.floor(random() * options.length))];
}

/** Minutos de pausa enteros entre 2 y 10; lo que no es un número vuelve a 5. */
export function clampBreakMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_BREAK_MINUTES;
  return Math.min(MAX_BREAK_MINUTES, Math.max(MIN_BREAK_MINUTES, Math.round(value)));
}

export interface ActiveBreakPreference {
  enabled: boolean;
  minutes: number;
}

/** Lee la preferencia guardada (JSON). Activada por defecto: solo `enabled: false` la apaga. */
export function parseActiveBreakPreference(raw: string | null): ActiveBreakPreference {
  let data: unknown = null;
  try {
    data = JSON.parse(raw ?? 'null');
  } catch {
    // Guardado corrupto: valores por defecto.
  }
  const p = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return { enabled: p.enabled !== false, minutes: clampBreakMinutes(p.minutes) };
}

/** Segundos que quedan hasta `endsAt`, por marcas de tiempo y nunca negativos. */
export function breakSecondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}
