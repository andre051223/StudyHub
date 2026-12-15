'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { clampBreakMinutes, DEFAULT_BREAK_MINUTES, parseActiveBreakPreference, type ActiveBreakPreference } from '@/lib/active-break';

/**
 * Alerta de pausa activa (`localStorage`, clave `studyhub_active_break`):
 * `{ enabled, minutes }` en JSON. Activada y con 5 minutos por defecto.
 *
 * Mismo patrón que `useSoundPreference`: `useSyncExternalStore` con snapshot
 * de servidor fijo, evento propio para sincronizar varios controles y
 * `storage` para sincronizar pestañas. `TimerProvider` la consulta justo al
 * terminar un tramo, así que un cambio hecho en otra pestaña se respeta.
 */
export const ACTIVE_BREAK_STORAGE_KEY = 'studyhub_active_break';

const EVENT = 'studyhub:active-break';

function read(): ActiveBreakPreference {
  try {
    return parseActiveBreakPreference(localStorage.getItem(ACTIVE_BREAK_STORAGE_KEY));
  } catch {
    return parseActiveBreakPreference(null);
  }
}

function write(patch: Partial<ActiveBreakPreference>): void {
  try {
    localStorage.setItem(ACTIVE_BREAK_STORAGE_KEY, JSON.stringify({ ...read(), ...patch }));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function isActiveBreakEnabled(): boolean {
  return read().enabled;
}

export function getActiveBreakMinutes(): number {
  return read().minutes;
}

function subscribe(onChange: () => void) {
  function onStorage(e: StorageEvent) {
    if (e.key === ACTIVE_BREAK_STORAGE_KEY) onChange();
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(EVENT, onChange);
  };
}

/** Para Configuración. Dos snapshots primitivos: uno con objeto nunca sería estable. */
export function useActiveBreakPreference() {
  const enabled = useSyncExternalStore(subscribe, isActiveBreakEnabled, () => true);
  const minutes = useSyncExternalStore(subscribe, getActiveBreakMinutes, () => DEFAULT_BREAK_MINUTES);
  const setEnabled = useCallback((next: boolean) => write({ enabled: next }), []);
  const setMinutes = useCallback((next: number) => write({ minutes: clampBreakMinutes(next) }), []);
  return { enabled, minutes, setEnabled, setMinutes };
}
