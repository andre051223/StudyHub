'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { CanvasObject, InkStroke, NoteCanvas } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { createHistory, pushHistory, redo as redoHistory, replacePresent, undo as undoHistory, type History } from '@/lib/ink/history';
import { mergeById } from '@/lib/ink/merge';
import { canvasBytes, MAX_CANVAS_BYTES, normalizeObjects, normalizePageHeight, normalizeStrokes } from '@/lib/ink/serialize';

export interface CanvasDoc {
  strokes: InkStroke[];
  objects: CanvasObject[];
}

export type SaveStatus = 'saved' | 'saving' | 'unsaved';

const SAVE_DELAY_MS = 1500;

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
 */
export function useCanvasPersistence(noteId: string, userId: string, initial: NoteCanvas | null) {
  const supabase = useMemo(() => createClient(), []);

  const initialDoc = useMemo<CanvasDoc>(
    () => ({ strokes: normalizeStrokes(initial?.strokes), objects: normalizeObjects(initial?.objects) }),
    [initial]
  );

  const [history, setHistory] = useState<History<CanvasDoc>>(() => createHistory(initialDoc));
  const historyRef = useRef(history);
  const [pageHeight, setPageHeightState] = useState(() => normalizePageHeight(initial?.page_height));
  const pageHeightRef = useRef(pageHeight);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [tooLarge, setTooLarge] = useState(
    () => canvasBytes(initialDoc.strokes, initialDoc.objects) > MAX_CANVAS_BYTES
  );

  /** Lo último que esta pestaña sabe que está guardado (base de la combinación). */
  const baseRef = useRef<CanvasDoc>(initialDoc);
  const savedHeightRef = useRef(pageHeight);
  const versionRef = useRef(initial?.version ?? 0);
  const existsRef = useRef(initial !== null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const againRef = useRef(false);
  /** El guardado se reprograma a sí mismo (tras combinar o si hubo cambios entretanto). */
  const saveRef = useRef<() => Promise<void>>(async () => {});

  const applyHistory = useCallback((next: History<CanvasDoc>) => {
    historyRef.current = next;
    setHistory(next);
  }, []);

  const isDirty = useCallback(
    () => historyRef.current.present !== baseRef.current || pageHeightRef.current !== savedHeightRef.current,
    []
  );

  const save = useCallback(async (): Promise<void> => {
    if (savingRef.current) {
      againRef.current = true;
      return;
    }
    if (!isDirty()) {
      setStatus('saved');
      return;
    }
    savingRef.current = true;
    setStatus('saving');

    const doc = historyRef.current.present;
    const height = pageHeightRef.current;
    const version = versionRef.current;
    const row = { strokes: doc.strokes, objects: doc.objects, page_height: height, version: version + 1 };

    let conflict = false;
    let failed = false;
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

    if (failed) {
      savingRef.current = false;
      setStatus('unsaved');
      toast.error('No se pudo guardar la tinta. Revisa tu conexión.');
      return;
    }

    if (conflict) {
      const { data: remote, error } = await supabase
        .from('note_canvas')
        .select('strokes, objects, page_height, version')
        .eq('note_id', noteId)
        .maybeSingle();
      savingRef.current = false;
      if (error) {
        setStatus('unsaved');
        toast.error('No se pudo guardar la tinta. Revisa tu conexión.');
        return;
      }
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
        const remoteHeight = normalizePageHeight(remote.page_height);
        savedHeightRef.current = remoteHeight;
        pageHeightRef.current = Math.max(pageHeightRef.current, remoteHeight);
        setPageHeightState(pageHeightRef.current);
        applyHistory(replacePresent(historyRef.current, merged));
        toast.warning('Otra pestaña guardó esta página. Se combinaron sus cambios con los tuyos.');
      }
      return saveRef.current();
    }

    versionRef.current = version + 1;
    existsRef.current = true;
    baseRef.current = doc;
    savedHeightRef.current = height;
    savingRef.current = false;
    setTooLarge(canvasBytes(doc.strokes, doc.objects) > MAX_CANVAS_BYTES);

    if (againRef.current || isDirty()) {
      againRef.current = false;
      setStatus('unsaved');
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void saveRef.current(), SAVE_DELAY_MS);
    } else {
      setStatus('saved');
    }
  }, [applyHistory, isDirty, noteId, supabase, userId]);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const schedule = useCallback(() => {
    setStatus('unsaved');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void save(), SAVE_DELAY_MS);
  }, [save]);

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

  /** La página crece sola; nunca se encoge por debajo de lo ya usado. */
  const growPageTo = useCallback(
    (height: number) => {
      const next = Math.min(100000, Math.ceil(height));
      if (next <= pageHeightRef.current) return;
      pageHeightRef.current = next;
      setPageHeightState(next);
      schedule();
    },
    [schedule]
  );

  // Al salir de la página: guardar lo pendiente y avisar si se cierra la
  // pestaña con cambios sin guardar.
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (isDirty()) e.preventDefault();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (timerRef.current) clearTimeout(timerRef.current);
      if (isDirty()) void save();
    };
  }, [isDirty, save]);

  return {
    doc: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    commit,
    undo,
    redo,
    pageHeight,
    growPageTo,
    status,
    tooLarge,
  };
}
