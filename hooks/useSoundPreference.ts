'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Sonido al terminar una sesión (`localStorage`, clave `studyhub_sound`).
 *
 * Activado por defecto: solo un `'off'` guardado lo apaga, así que quien no
 * ha tocado el ajuste sigue oyendo la campana como hasta ahora. No es un
 * atributo de <html> (no cambia cómo se pinta nada), por eso no usa
 * `useHtmlPreference`, pero sigue el mismo patrón: `useSyncExternalStore` con
 * snapshot de servidor fijo, evento propio para sincronizar varios controles
 * y `storage` para sincronizar pestañas.
 *
 * `TimerProvider` lo consulta con `isSoundEnabled()` justo antes de sonar,
 * así que un cambio hecho en otra pestaña se respeta sin recargar.
 */
export const SOUND_STORAGE_KEY = 'studyhub_sound';

const EVENT = 'studyhub:sound';

export function isSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  function onStorage(e: StorageEvent) {
    if (e.key === SOUND_STORAGE_KEY) onChange();
  }
  window.addEventListener('storage', onStorage);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(EVENT, onChange);
  };
}

export function useSoundEnabled(): [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, isSoundEnabled, () => true);
  const set = useCallback((next: boolean) => setSoundEnabled(next), []);
  return [enabled, set];
}
