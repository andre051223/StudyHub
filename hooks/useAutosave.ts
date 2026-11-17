'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { retryDelay, shouldSave, type AutosaveStatus } from '@/lib/autosave';

/** «Guardando…» solo aparece si la petición tarda más que esto. */
export const SLOW_SAVE_MS = 400;

interface Options {
  /** Instantánea de lo que se guarda (`snapshotOf`). Se lee por ref, nunca de un closure congelado. */
  getSnapshot: () => string;
  /** Hace la petición. `true` si guardó, `false` si falló. */
  save: () => Promise<boolean>;
  /** Espera tras el último `markDirty()`. */
  delayMs: number;
  /** Id del toast de error: nunca hay más de uno en pantalla. */
  errorToastId: string;
  errorMessage?: string;
}

function isHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

function isOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/**
 * Autoguardado con espera, sin bucles y sin alertas acumuladas.
 *
 * - **Solo `markDirty()` programa un guardado.** Ningún efecto depende del
 *   estado: antes un `useEffect` que dependía de `saveStatus` volvía a
 *   programarse al pasar por «guardando» y hacía un UPDATE por segundo para
 *   siempre.
 * - Antes de cada petición compara la instantánea con la última guardada
 *   (`shouldSave`); si no cambió, no hay petición.
 * - Un guardado a la vez: lo que llegue durante la petición se reprograma al
 *   terminar.
 * - Sin conexión o con la petición fallida: estado `'offline'`, reintentos con
 *   `retryDelay` y en cuanto vuelve el evento `online`.
 * - En segundo plano guarda una vez (`flush`) y suspende temporizadores y
 *   reintentos hasta que la pestaña vuelve a estar visible.
 */
export function useAutosave({ getSnapshot, save, delayMs, errorToastId, errorMessage }: Options) {
  const [status, setStatusState] = useState<AutosaveStatus>('saved');
  const statusRef = useRef<AutosaveStatus>('saved');
  const setStatus = useCallback((next: AutosaveStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const opts = useRef({ getSnapshot, save, delayMs, errorToastId, errorMessage });
  useEffect(() => {
    opts.current = { getSnapshot, save, delayMs, errorToastId, errorMessage };
  });

  const lastSavedRef = useRef<string | null>(null);
  /** Hubo `markDirty()` desde el último guardado correcto. */
  const dirtyRef = useRef(false);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const pendingRef = useRef(false);
  const attemptRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slowRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runRef = useRef<() => Promise<void>>(async () => {});

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const schedule = useCallback(
    (ms: number) => {
      clearTimer();
      // En segundo plano no se programa nada: al volver se reanuda.
      if (isHidden()) return;
      timerRef.current = setTimeout(() => void runRef.current(), ms);
    },
    [clearTimer]
  );

  const failed = useCallback(() => {
    dirtyRef.current = true;
    setStatus('offline');
    const attempt = attemptRef.current;
    attemptRef.current = attempt + 1;
    // Un fallo suelto (p. ej. la primera petición al volver de segundo plano)
    // se reintenta en silencio; el aviso sale si vuelve a fallar con la
    // pestaña visible y conexión. Siempre con el mismo id: nunca se apilan.
    if (attempt >= 1 && !isHidden() && isOnline()) {
      toast.error(opts.current.errorMessage ?? 'No se pudo guardar. Revisa tu conexión.', { id: opts.current.errorToastId });
    }
    schedule(retryDelay(attempt));
  }, [schedule, setStatus]);

  const run = useCallback(async (): Promise<void> => {
    clearTimer();
    if (inFlightRef.current) {
      pendingRef.current = true;
      return;
    }
    if (!dirtyRef.current) return;

    const snapshot = opts.current.getSnapshot();
    if (!shouldSave(lastSavedRef.current, snapshot)) {
      dirtyRef.current = false;
      attemptRef.current = 0;
      setStatus('saved');
      return;
    }
    if (!isOnline()) {
      // Sin conexión ni se intenta: se espera al evento `online` (y, por si
      // el navegador no lo emite, a la espera creciente).
      setStatus('offline');
      schedule(retryDelay(attemptRef.current));
      attemptRef.current += 1;
      return;
    }

    dirtyRef.current = false;
    pendingRef.current = false;
    if (slowRef.current) clearTimeout(slowRef.current);
    slowRef.current = setTimeout(() => setStatus('saving'), SLOW_SAVE_MS);

    const request = (async () => {
      let ok = false;
      try {
        ok = await opts.current.save();
      } catch {
        ok = false;
      }
      if (slowRef.current) clearTimeout(slowRef.current);
      slowRef.current = null;
      inFlightRef.current = null;

      if (!ok) {
        failed();
        return;
      }
      lastSavedRef.current = snapshot;
      attemptRef.current = 0;
      toast.dismiss(opts.current.errorToastId);
      if (pendingRef.current || dirtyRef.current) {
        pendingRef.current = false;
        dirtyRef.current = true;
        setStatus('unsaved');
        schedule(opts.current.delayMs);
      } else {
        setStatus('saved');
      }
    })();
    inFlightRef.current = request;
    await request;
  }, [clearTimer, failed, schedule, setStatus]);

  useEffect(() => {
    runRef.current = run;
  }, [run]);

  /** Algo cambió: se guarda `delayMs` después del último cambio. */
  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    if (statusRef.current !== 'offline') setStatus('unsaved');
    if (inFlightRef.current) pendingRef.current = true;
    schedule(opts.current.delayMs);
  }, [schedule, setStatus]);

  /** Guarda ya lo pendiente (esperando a la petición en curso, si la hay). */
  const flush = useCallback(async () => {
    clearTimer();
    if (inFlightRef.current) await inFlightRef.current;
    await runRef.current();
  }, [clearTimer]);

  /** Toma lo actual como «ya guardado» (la nota tal como llegó del servidor). */
  const resetBaseline = useCallback(() => {
    lastSavedRef.current = opts.current.getSnapshot();
    dirtyRef.current = false;
    setStatus('saved');
  }, [setStatus]);

  const hasUnsavedChanges = useCallback(
    () => dirtyRef.current && shouldSave(lastSavedRef.current, opts.current.getSnapshot()),
    []
  );

  useEffect(() => {
    function onVisibility() {
      if (isHidden()) {
        // Una sola vez al irse; luego todo queda en pausa.
        void flush();
        clearTimer();
      } else if (dirtyRef.current) {
        void runRef.current();
      }
    }
    function onOnline() {
      if (!dirtyRef.current) return;
      attemptRef.current = 0;
      void runRef.current();
    }
    function onPageHide() {
      void flush();
    }
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (hasUnsavedChanges()) e.preventDefault();
    }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearTimer();
      if (slowRef.current) clearTimeout(slowRef.current);
      // Al salir de la página (p. ej. volver al cuaderno) se guarda lo pendiente.
      if (hasUnsavedChanges()) void runRef.current();
    };
  }, [clearTimer, flush, hasUnsavedChanges]);

  return { status, markDirty, flush, resetBaseline, hasUnsavedChanges };
}
