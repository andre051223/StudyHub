/**
 * Desplazamiento de la hoja con un dedo, hecho por la página y no por el
 * navegador.
 *
 * Mientras el lápiz puede dibujar («Lápiz y teclado» y «Solo dibujo») la hoja
 * lleva `touch-action: none`: el navegador no desplaza con ningún puntero, ni
 * con el lápiz. `touch-action` no distingue lápiz de dedo, así que el dedo se
 * desplaza aquí, con inercia al soltar. Antes la hoja tenía
 * `touch-action: pan-x pan-y` y se intentaba frenar al lápiz cancelando sus
 * `touchstart`; Chrome entrega esos eventos como no cancelables durante la
 * inercia de un desplazamiento anterior (o con otro dedo ya desplazando), y
 * entonces el lápiz desplazaba la hoja como un dedo y el trazo se perdía.
 */

export interface PanSample {
  /** `event.timeStamp` (ms, mismo origen que `performance.now()`). */
  t: number;
  x: number;
  y: number;
}

export interface Velocity {
  /** px/ms en el sentido del scroll (contrario al movimiento del dedo). */
  vx: number;
  vy: number;
}

/** Recorrido (px) a partir del cual un toque deja de ser toque y desplaza. */
export const PAN_SLOP_PX = 6;
/** Un dedo apoyado más que esto no es un toque (una mano en reposo, p. ej.). */
export const TAP_MAX_MS = 400;
/** Solo cuentan para la velocidad final las muestras de estos últimos ms. */
const VELOCITY_WINDOW_MS = 100;
/** Si el dedo se quedó quieto más que esto antes de soltar, no hay inercia. */
const STILL_MS = 60;
/** Tope de velocidad de la inercia (px/ms). */
export const MAX_SPEED = 6;
/** Por debajo de esta velocidad (px/ms) la inercia se detiene. */
export const MIN_SPEED = 0.02;
/** Fracción de velocidad que se conserva cada 16 ms. */
const FRICTION_PER_FRAME = 0.95;

const STOPPED: Velocity = { vx: 0, vy: 0 };

/** ¿Fue un toque corto y sin moverse? `distance` en px de pantalla, `ms` apoyado. */
export function isTap(distance: number, ms: number): boolean {
  return distance < PAN_SLOP_PX && ms >= 0 && ms <= TAP_MAX_MS;
}

/** Apunta una muestra y descarta las que ya no cuentan para la velocidad. */
export function pushSample(samples: PanSample[], sample: PanSample): void {
  samples.push(sample);
  while (samples.length > 2 && sample.t - samples[0].t > VELOCITY_WINDOW_MS) samples.shift();
}

/** Velocidad con la que sigue la hoja al levantar el dedo en `now`. */
export function releaseVelocity(samples: PanSample[], now: number): Velocity {
  if (samples.length < 2) return STOPPED;
  const last = samples[samples.length - 1];
  if (now - last.t > STILL_MS) return STOPPED;
  const first = samples.find((s) => last.t - s.t <= VELOCITY_WINDOW_MS) ?? samples[0];
  const dt = last.t - first.t;
  if (dt <= 0) return STOPPED;
  let vx = -(last.x - first.x) / dt;
  let vy = -(last.y - first.y) / dt;
  const speed = Math.hypot(vx, vy);
  if (speed < MIN_SPEED) return STOPPED;
  if (speed > MAX_SPEED) {
    vx *= MAX_SPEED / speed;
    vy *= MAX_SPEED / speed;
  }
  return { vx, vy };
}

/** Un paso de la inercia: cuánto desplazar en `dt` ms y la velocidad que queda. */
export function momentumStep(v: Velocity, dt: number): { dx: number; dy: number; v: Velocity; done: boolean } {
  const decay = Math.pow(FRICTION_PER_FRAME, dt / 16);
  const vx = v.vx * decay;
  const vy = v.vy * decay;
  return { dx: vx * dt, dy: vy * dt, v: { vx, vy }, done: Math.hypot(vx, vy) < MIN_SPEED };
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(Math.max(min, max), Math.max(min, n));
}
