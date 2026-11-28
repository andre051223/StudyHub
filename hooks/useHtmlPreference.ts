'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Preferencia de interfaz guardada en `localStorage` y reflejada como atributo
 * de <html> (`data-theme`, `data-sidebar`).
 *
 * La fuente de verdad es el atributo: lo fija `themeInitScript` (app/layout.tsx)
 * antes del primer render, así que el CSS ya pinta el estado correcto sin
 * esperar a React y no hay parpadeo. React solo lo lee para el texto de los
 * controles y su `aria-*`.
 *
 * `useSyncExternalStore` con un snapshot de servidor fijo cumple la regla de
 * hidratación de `ThemeToggle`: el servidor y el primer render del cliente
 * dan el mismo valor, y el cliente se corrige justo después.
 *
 * Varios controles pueden mostrar la misma preferencia a la vez (la barra
 * lateral, la barra móvil y la pantalla de Configuración): al cambiarla se
 * emite un evento para que todos se actualicen, y el evento `storage` hace
 * lo mismo entre pestañas.
 */
export interface HtmlPreference<T extends string> {
  /** Atributo de <html> sin el prefijo `data-` (p. ej. `theme`). */
  attribute: string;
  /** Clave de localStorage. */
  storageKey: string;
  /** Valores admitidos: cualquier otro se ignora. */
  values: readonly T[];
  /** Valor del servidor y respaldo cuando no hay nada guardado. */
  fallback: T;
  /** Respaldo del cliente cuando no hay atributo ni valor guardado (p. ej. el tema del sistema). */
  clientFallback?: () => T;
}

const EVENT = 'studyhub:preference';

function readStored<T extends string>(pref: HtmlPreference<T>): T | null {
  try {
    const stored = localStorage.getItem(pref.storageKey);
    return pref.values.includes(stored as T) ? (stored as T) : null;
  } catch {
    return null;
  }
}

/** Valor actual en el cliente: atributo, luego localStorage, luego el respaldo. */
export function readPreference<T extends string>(pref: HtmlPreference<T>): T {
  const attr = document.documentElement.dataset[pref.attribute];
  if (pref.values.includes(attr as T)) return attr as T;
  return readStored(pref) ?? pref.clientFallback?.() ?? pref.fallback;
}

/** Escribe la preferencia en <html> y en localStorage, y avisa a los demás controles. */
export function writePreference<T extends string>(pref: HtmlPreference<T>, value: T): void {
  document.documentElement.dataset[pref.attribute] = value;
  try {
    localStorage.setItem(pref.storageKey, value);
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: pref.storageKey }));
}

export function useHtmlPreference<T extends string>(pref: HtmlPreference<T>): [T, (value: T) => void] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      function onStorage(e: StorageEvent) {
        if (e.key !== pref.storageKey) return;
        // Otra pestaña cambió la preferencia: se aplica también aquí.
        const next = readStored(pref);
        if (next) document.documentElement.dataset[pref.attribute] = next;
        onChange();
      }
      function onLocal(e: Event) {
        if ((e as CustomEvent<string>).detail === pref.storageKey) onChange();
      }
      window.addEventListener('storage', onStorage);
      window.addEventListener(EVENT, onLocal);
      return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener(EVENT, onLocal);
      };
    },
    // `pref` es una constante de módulo en todos los usos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const value = useSyncExternalStore(
    subscribe,
    () => readPreference(pref),
    () => pref.fallback
  );

  const set = useCallback(
    (next: T) => writePreference(pref, next),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  return [value, set];
}

// ── Preferencias concretas ──────────────────────────────────────────────

export type Theme = 'light' | 'dark';

export const THEME_PREFERENCE: HtmlPreference<Theme> = {
  attribute: 'theme',
  storageKey: 'studyhub_theme',
  values: ['light', 'dark'],
  fallback: 'light',
  clientFallback: () =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
};

export type SidebarState = 'expanded' | 'collapsed';

export const SIDEBAR_PREFERENCE: HtmlPreference<SidebarState> = {
  attribute: 'sidebar',
  storageKey: 'studyhub_sidebar',
  values: ['expanded', 'collapsed'],
  fallback: 'expanded',
};

export function useTheme() {
  return useHtmlPreference(THEME_PREFERENCE);
}

export function useSidebarState() {
  return useHtmlPreference(SIDEBAR_PREFERENCE);
}
