'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { CanvasObject, InkStroke, NoteCanvas } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { createHistory, pushHistory, redo as redoHistory, replacePresent, undo as undoHistory, type History } from '@/lib/ink/history';
import { mergeById } from '@/lib/ink/merge';
import { canvasBytes, MAX_CANVAS_BYTES, normalizeObjects, normalizePageHeight, normalizePageWidth, normalizeStrokes } from '@/lib/ink/serialize';
import {
  contentBounds,
  expandPage,
  growForBounds,
  growForText,
  mergePageSize,
  trimToContent,
  type PageAxis,
  type PageSize,
  type ReachBox,
} from '@/lib/ink/page';
import { retryDelay, type AutosaveStatus } from '@/lib/autosave';
import { SLOW_SAVE_MS } from '@/hooks/useAutosave';

export interface CanvasDoc {
  strokes: InkStroke[];
  objects: CanvasObject[];
}

export type SaveStatus = AutosaveStatus;

const SAVE_DELAY_MS = 1500;
const INK_ERROR_TOAST = 'ink-save-error';
const INK_ERROR_MESSAGE = 'No se pudo guardar la tinta. Revisa tu conexión.';

function isHidden() {
  return document.visibilityState === 'hidden';
}

function isOnline() {
  return navigator.onLine !== false;
}

function sameSize(a: PageSize, b: PageSize) {
  return a.width === b.width && a.height === b.height;
}

/**
 * Estado de la tinta y los objetos de una página, con deshacer/rehacer y
 * autoguardado en `note_canvas`.
 *
 * - **Autoguardado** 1,5 s después del último cambio. Como en NoteEditor, el
 *   guardado lee el documento por `ref`, nunca de un closure congelado.
 * - **Control de versión:** cada guardado exige que `version` siga siendo la
 *   que esta pestaña conoce (`UPDATE … WHERE version = v`). Si otra pestaña
 *   guardó antes, no se pisa: se trae lo suyo, se combina con lo de aquí
 *   (`mergeById`, a tres bandas) y se vuelve a guardar. Se avisa, y no se
 *   pierde el trabajo de ninguna de las dos.
 * - **Tamaño de la hoja** (`page_width`, `page_height`): crece con la tinta,
 *   los objetos y el texto (`lib/ink/page.ts`), se amplía con el botón y se
 *   recorta al contenido. Cambiarlo marca la página como pendiente de guardar.
 *   Al combinar con otra pestaña se usa `mergePageSize` (a tres bandas por
 *   eje): un recorte hecho en la otra pestaña no se deshace aquí.
 * - **Conexión y segundo plano**, con las mismas reglas que `useAutosave`:
 *   sin conexión o con la petición fallida, estado `'offline'` y reintentos
 *   con `retryDelay` (y en cuanto llega `online`); en segundo plano se guarda
 *   una vez y se suspenden los reintentos. Los avisos llevan id fijo, así no
 *   se acumulan al volver a la pestaña.
 */
export function useCanvasPersistence(noteId: string, userId: string, initial: NoteCanvas | null) {
  const supabase = useMemo(() => createClient(), []);

  const initialDoc = useMemo<CanvasDoc>(
    () => ({ strokes: normalizeStrokes(initial?.strokes), objects: normalizeObjects(initial?.objects) }),
    [initial]
  );

  const [history, setHistory] = useState<History<CanvasDoc>>(() => createHistory(initialDoc));
  const historyRef = useRef(history);
  const [pageSize, setPageSizeState] = useState<PageSize>(() => ({
    width: normalizePageWidth(initial?.page_width),
    height: normalizePageHeight(initial?.page_height),
  }));
  const pageSizeRef = useRef(pageSize);
  /** Alto de la capa de texto (Tiptap), que informa NotePage: el recorte y la combinación no lo cortan. */
  const [textHeight, setTextHeightState] = useState(0);
  const textHeightRef = useRef(0);
  const [status, setStatusState] = useState<SaveStatus>('saved');
  const statusRef = useRef<SaveStatus>('saved');
  const setStatus = useCallback((next: SaveStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);
  const [tooLarge, setTooLarge] = useState(
    () => canvasBytes(initialDoc.strokes, initialDoc.objects) > MAX_CANVAS_BYTES
  );

  /** Lo último que esta pestaña sabe que está guardado (base de la combinación). */
  const baseRef = useRef<CanvasDoc>(initialDoc);
  /** Tamaño guardado que conoce esta pestaña (base de la combinación del tamaño). */
  const savedSizeRef = useRef(pageSize);
  const versionRef = useRef(initial?.version ?? 0);
  const existsRef = useRef(initial !== null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const againRef = useRef(false);
  const attemptRef = useRef(0);
  const slowRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** El guardado se reprograma a sí mismo (tras combinar o si hubo cambios entretanto). */
  const saveRef = useRef<() => Promise<void>>(async () => {});

  const applyHistory = useCallback((next: History<CanvasDoc>) => {
    historyRef.current = next;
    setHistory(next);
  }, []);

  const isDirty = useCallback(
    () => historyRef.current.present !== baseRef.current || !sameSize(pageSizeRef.current, savedSizeRef.current),
    []
  );

  /** Programa el siguiente guardado; en segundo plano no se programa nada. */
  const scheduleIn = useCallback((ms: number) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (isHidden()) return;
    timerRef.current = setTimeout(() => void saveRef.current(), ms);
  }, []);

  /** Fallo de red o de la petición: sin conexión, reintento con espera creciente. */
  const onFailure = useCallback(() => {
    savingRef.current = false;
    setStatus('offline');
    const attempt = attemptRef.current;
    attemptRef.current = attempt + 1;
    if (attempt >= 1 && !isHidden() && isOnline()) toast.error(INK_ERROR_MESSAGE, { id: INK_ERROR_TOAST });
    scheduleIn(retryDelay(attempt));
  }, [scheduleIn, setStatus]);

  const save = useCallback(async (): Promise<void> => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (savingRef.current) {
      againRef.current = true;
      return;
    }
    if (!isDirty()) {
      attemptRef.current = 0;
      setStatus('saved');
      return;
    }
    if (!isOnline()) {
      setStatus('offline');
      scheduleIn(retryDelay(attemptRef.current));
      attemptRef.current += 1;
      return;
    }
    savingRef.current = true;
    // «Guardando…» solo si tarda: sin parpadeo en cada trazo.
    if (slowRef.current) clearTimeout(slowRef.current);
    slowRef.current = setTimeout(() => setStatus('saving'), SLOW_SAVE_MS);
    const clearSlow = () => {
      if (slowRef.current) clearTimeout(slowRef.current);
      slowRef.current = null;
    };

    const doc = historyRef.current.present;
    const size = pageSizeRef.current;
    const version = versionRef.current;
    const row = {
      strokes: doc.strokes,
      objects: doc.objects,
      page_width: size.width,
      page_height: size.height,
      version: version + 1,
    };

    let conflict = false;
    let failed = false;
    try {
      if (!existsRef.current) {
        const { error } = await supabase.from('note_canvas').insert({ note_id: noteId, user_id: userId, ...row });
        if (error?.code === '23505') conflict = true;
        else if (error) failed = true;
      } else {
        const { data, error } = await supabase
          .from('note_canvas')
          .update(row)
          .eq('note_id', noteId)
          .eq('version', version)
          .select('version');
        if (error) failed = true;
        else if (!data || data.length === 0) conflict = true;
      }
    } catch {
      failed = true;
    }

    if (failed) {
      clearSlow();
      onFailure();
      return;
    }

    if (conflict) {
      let remote: { strokes: unknown; objects: unknown; page_width: unknown; page_height: unknown; version: number } | null = null;
      let fetchFailed = false;
      try {
        const res = await supabase
          .from('note_canvas')
          .select('strokes, objects, page_width, page_height, version')
          .eq('note_id', noteId)
          .maybeSingle();
        if (res.error) fetchFailed = true;
        else remote = res.data;
      } catch {
        fetchFailed = true;
      }
      clearSlow();
      if (fetchFailed) {
        onFailure();
        return;
      }
      savingRef.current = false;
      if (!remote) {
        // La otra pestaña borró la fila: se vuelve a crear.
        existsRef.current = false;
        versionRef.current = 0;
      } else {
        const remoteDoc: CanvasDoc = {
          strokes: normalizeStrokes(remote.strokes),
          objects: normalizeObjects(remote.objects),
        };
        const local = historyRef.current.present;
        const merged: CanvasDoc = {
          strokes: mergeById(baseRef.current.strokes, local.strokes, remoteDoc.strokes),
          objects: mergeById(baseRef.current.objects, local.objects, remoteDoc.objects),
        };
        baseRef.current = remoteDoc;
        versionRef.current = remote.version;
        existsRef.current = true;
        const remoteSize: PageSize = {
          width: normalizePageWidth(remote.page_width),
          height: normalizePageHeight(remote.page_height),
        };
        const mergedSize = mergePageSize(
          savedSizeRef.current,
          pageSizeRef.current,
          remoteSize,
          contentBounds(merged.strokes, merged.objects),
          textHeightRef.current
        );
        savedSizeRef.current = remoteSize;
        pageSizeRef.current = mergedSize;
        setPageSizeState(mergedSize);
        applyHistory(replacePresent(historyRef.current, merged));
        toast.warning('Otra pestaña guardó esta página. Se combinaron sus cambios con los tuyos.', { id: 'ink-merge' });
      }
      return saveRef.current();
    }

    clearSlow();
    versionRef.current = version + 1;
    existsRef.current = true;
    baseRef.current = doc;
    savedSizeRef.current = size;
    savingRef.current = false;
    attemptRef.current = 0;
    toast.dismiss(INK_ERROR_TOAST);
    setTooLarge(canvasBytes(doc.strokes, doc.objects) > MAX_CANVAS_BYTES);

    if (againRef.current || isDirty()) {
      againRef.current = false;
      setStatus('unsaved');
      scheduleIn(SAVE_DELAY_MS);
    } else {
      setStatus('saved');
    }
  }, [applyHistory, isDirty, noteId, onFailure, scheduleIn, setStatus, supabase, userId]);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const schedule = useCallback(() => {
    if (statusRef.current !== 'offline') setStatus('unsaved');
    if (savingRef.current) againRef.current = true;
    scheduleIn(SAVE_DELAY_MS);
  }, [scheduleIn, setStatus]);

  /** Cambio que entra en la pila de deshacer. */
  const commit = useCallback(
    (next: CanvasDoc) => {
      applyHistory(pushHistory(historyRef.current, next));
      schedule();
    },
    [applyHistory, schedule]
  );

  const undo = useCallback(() => {
    const h = historyRef.current;
    if (h.past.length === 0) return;
    applyHistory(undoHistory(h));
    schedule();
  }, [applyHistory, schedule]);

  const redo = useCallback(() => {
    const h = historyRef.current;
    if (h.future.length === 0) return;
    applyHistory(redoHistory(h));
    schedule();
  }, [applyHistory, schedule]);

  /** Aplica un tamaño nuevo de la hoja (las funciones de lib/ink/page.ts devuelven el mismo objeto si no cambia). */
  const applySize = useCallback(
    (next: PageSize) => {
      if (sameSize(next, pageSizeRef.current)) return;
      pageSizeRef.current = next;
      setPageSizeState(next);
      schedule();
    },
    [schedule]
  );

  /**
   * La hoja crece sola (a la derecha y hacia abajo) para lo que llega hasta
   * `bounds`: un trazo terminado, un objeto, una selección movida. Nunca encoge.
   */
  const growPage = useCallback(
    (bounds: ReachBox | null) => applySize(growForBounds(pageSizeRef.current, bounds)),
    [applySize]
  );

  /** Alto de la capa de texto: la hoja crece hacia abajo con él. */
  const setTextHeight = useCallback(
    (height: number) => {
      textHeightRef.current = height;
      setTextHeightState(height);
      applySize(growForText(pageSizeRef.current, height));
    },
    [applySize]
  );

  /** Botón «Ampliar hoja»: una hoja más a la derecha o hacia abajo. */
  const expand = useCallback((axis: PageAxis) => applySize(expandPage(pageSizeRef.current, axis).size), [applySize]);

  /** «Recortar al contenido»: no borra nada (ni tinta, ni objetos, ni texto). */
  const trim = useCallback(() => {
    const d = historyRef.current.present;
    applySize(trimToContent(pageSizeRef.current, contentBounds(d.strokes, d.objects), textHeightRef.current));
  }, [applySize]);

  // Segundo plano, reconexión y salida de la página: guardar lo pendiente,
  // suspender los reintentos mientras no se ve y avisar si se cierra la
  // pestaña con cambios sin guardar.
  useEffect(() => {
    function onVisibility() {
      if (isHidden()) {
        if (isDirty()) void saveRef.current();
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = null;
      } else if (isDirty()) {
        void saveRef.current();
      }
    }
    function onOnline() {
      if (!isDirty()) return;
      attemptRef.current = 0;
      void saveRef.current();
    }
    function onPageHide() {
      if (isDirty()) void saveRef.current();
    }
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (isDirty()) e.preventDefault();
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
      if (timerRef.current) clearTimeout(timerRef.current);
      if (slowRef.current) clearTimeout(slowRef.current);
      if (isDirty()) void saveRef.current();
    };
  }, [isDirty]);

  return {
    doc: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    commit,
    undo,
    redo,
    pageSize,
    textHeight,
    growPage,
    setTextHeight,
    expand,
    trim,
    status,
    tooLarge,
  };
}
