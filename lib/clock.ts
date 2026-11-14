/**
 * Funciones puras del reloj de Colombia del dashboard
 * (`components/dashboard/ColombiaClock.tsx`).
 *
 * Viven aparte del componente para poder probarlas sin DOM ni temporizadores:
 * el desfase con el servidor, la espera hasta el próximo segundo exacto y el
 * formato en la zona de Bogotá.
 */

export const COLOMBIA_TIME_ZONE = 'America/Bogota';

/**
 * Colombia no tiene horario de verano desde 1993: su desfase es siempre
 * UTC−5. Eso permite construir el atributo `dateTime` sin consultar tablas de
 * zonas horarias.
 */
const COLOMBIA_OFFSET_MS = -5 * 60 * 60 * 1000;

/**
 * Desfase entre el reloj del servidor y el del dispositivo, en milisegundos.
 *
 * `serverNow` se generó en algún punto entre el envío (`sentAt`) y la
 * respuesta (`receivedAt`); se asume que a mitad del viaje, así que se le
 * suma la mitad del tiempo de ida y vuelta. Sumar el resultado a
 * `Date.now()` da la hora del servidor.
 */
export function computeClockOffset(serverNow: number, sentAt: number, receivedAt: number): number {
  const roundTrip = Math.max(0, receivedAt - sentAt);
  return serverNow + roundTrip / 2 - receivedAt;
}

/** Milisegundos que faltan para el siguiente cambio de segundo (1–1000). */
export function msUntilNextSecond(now: number): number {
  const remainder = ((now % 1000) + 1000) % 1000;
  return 1000 - remainder;
}

/** Trunca un instante al inicio de su segundo. */
export function floorToSecond(now: number): number {
  return Math.floor(now / 1000) * 1000;
}

const colombiaTimeFormat = new Intl.DateTimeFormat('es-CO', {
  timeZone: COLOMBIA_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** `HH:MM:SS` en 24 h, en la hora de Colombia, sea cual sea la zona del equipo. */
export function formatColombiaTime(ms: number): string {
  // Algunas versiones de ICU separan con un punto en es-CO; se normaliza a «:».
  return colombiaTimeFormat
    .formatToParts(ms)
    .filter((p) => p.type === 'hour' || p.type === 'minute' || p.type === 'second')
    .map((p) => p.value)
    .join(':');
}

/** ISO 8601 con el desfase de Colombia, p. ej. `2026-11-13T19:30:05-05:00`. */
export function colombiaIsoString(ms: number): string {
  const shifted = new Date(floorToSecond(ms) + COLOMBIA_OFFSET_MS);
  return `${shifted.toISOString().slice(0, 19)}-05:00`;
}
