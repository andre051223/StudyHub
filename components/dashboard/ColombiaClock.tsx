'use client';

import { useSyncExternalStore } from 'react';
import {
  colombiaIsoString,
  computeClockOffset,
  floorToSecond,
  formatColombiaTime,
  msUntilNextSecond,
} from '@/lib/clock';

/**
 * Reloj con la hora exacta de Colombia.
 *
 * - **Hora exacta:** se mide el desfase entre el reloj del dispositivo y el del
 *   servidor (`/api/time`) y se aplica a cada tic. Se resincroniza cada 10 min
 *   y al volver a la pestaña. Si la petición falla, se usa el reloj local sin
 *   avisar: un reloj algo desviado es mejor que un error en el dashboard.
 * - **Sin saltos:** el primer tic espera al próximo cambio de segundo y los
 *   siguientes van cada 1000 ms; al resincronizar se vuelve a alinear.
 * - **Sin desajuste de hidratación:** igual que `LocalDate`, el snapshot del
 *   servidor es `null` (allí la hora sería la de UTC en el momento del render).
 *
 * El estado vive en un almacén de módulo y solo se suscribe este componente,
 * así que el re-render de cada segundo no toca al resto del dashboard.
 */

const RESYNC_MS = 10 * 60 * 1000;
/** Margen para que el tic caiga ya dentro del segundo nuevo y no justo antes. */
const TICK_MARGIN_MS = 15;

let offsetMs = 0;
let currentSecond: number | null = null;
let syncing = false;
const listeners = new Set<() => void>();

let alignTimeout: ReturnType<typeof setTimeout> | undefined;
let tickInterval: ReturnType<typeof setInterval> | undefined;
let resyncInterval: ReturnType<typeof setInterval> | undefined;

function correctedNow(): number {
  return Date.now() + offsetMs;
}

function emit() {
  const second = floorToSecond(correctedNow());
  if (second === currentSecond) return;
  currentSecond = second;
  for (const listener of listeners) listener();
}

function stopTicking() {
  clearTimeout(alignTimeout);
  clearInterval(tickInterval);
  alignTimeout = undefined;
  tickInterval = undefined;
}

function startTicking() {
  stopTicking();
  emit();
  alignTimeout = setTimeout(() => {
    emit();
    tickInterval = setInterval(emit, 1000);
  }, msUntilNextSecond(correctedNow()) + TICK_MARGIN_MS);
}

async function sync() {
  if (syncing) return;
  syncing = true;
  try {
    const sentAt = Date.now();
    const res = await fetch('/api/time', { cache: 'no-store' });
    const receivedAt = Date.now();
    if (!res.ok) return;
    const body: unknown = await res.json();
    const serverNow = (body as { now?: unknown } | null)?.now;
    if (typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return;
    offsetMs = computeClockOffset(serverNow, sentAt, receivedAt);
    // Puede haber desaparecido el último suscriptor mientras llegaba la respuesta.
    if (listeners.size > 0) startTicking();
  } catch {
    // Sin conexión o servidor caído: se sigue con el reloj del dispositivo.
  } finally {
    syncing = false;
  }
}

function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return;
  // Los navegadores frenan los temporizadores de pestañas ocultas: se realinea
  // en el acto y se pide la hora otra vez por si el equipo estuvo suspendido.
  startTicking();
  void sync();
}

function start() {
  startTicking();
  void sync();
  resyncInterval = setInterval(() => void sync(), RESYNC_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
}

function stop() {
  stopTicking();
  clearInterval(resyncInterval);
  resyncInterval = undefined;
  document.removeEventListener('visibilitychange', onVisibilityChange);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop();
  };
}

function getSnapshot(): number {
  if (currentSecond === null) currentSecond = floorToSecond(correctedNow());
  return currentSecond;
}

const getServerSnapshot = () => null;

export function ColombiaClock() {
  const now = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return (
    <div className="inline-flex flex-col items-start rounded-lg border-[1.5px] border-[color-mix(in_srgb,var(--color-primary)_40%,transparent)] bg-[var(--color-surface)] px-4 py-1.5">
      <span className="text-eyebrow">Hora</span>
      <time
        role="timer"
        dateTime={now === null ? undefined : colombiaIsoString(now)}
        aria-label="Hora actual en Colombia"
        aria-live="off"
        className="figure-display text-xl sm:text-2xl leading-tight text-[var(--color-primary)]"
      >
        {now === null ? <span className="invisible">00:00:00</span> : formatColombiaTime(now)}
      </time>
    </div>
  );
}
