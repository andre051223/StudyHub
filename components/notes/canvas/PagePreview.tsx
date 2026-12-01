'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CanvasObject, InkStroke, PaperType } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { normalizeObjects, normalizePageHeight, normalizePageWidth, normalizeStrokes } from '@/lib/ink/serialize';
import { MIN_PAGE_WIDTH, TEXT_COLUMN_WIDTH } from '@/lib/ink/points';
import { MARGIN_X, PAPER_PALETTE, paperBackground } from '../paper';
import { canvasResolution, drawStroke, prepareCanvas } from './render';
import { ObjectView } from './objects/ObjectView';

interface Props {
  noteId: string;
  contentText: string | null;
  paperType: PaperType;
  paperSpacing: number;
}

interface Ink {
  strokes: InkStroke[];
  objects: CanvasObject[];
  pageWidth: number;
  pageHeight: number;
}

/**
 * Lo ya cargado en esta visita, por página. Se muestra al instante al volver
 * a una página, pero siempre se vuelve a pedir: guardar tinta escribe en
 * `note_canvas` y no cambia `notes.updated_at`, así que no sirve de versión.
 */
const cache = new Map<string, Ink | null>();

/**
 * Alto lógico máximo que se dibuja en una hoja de 960: la vista previa solo
 * enseña el principio. Una hoja más ancha se ve más pequeña y enseña más alto,
 * en proporción.
 */
const MAX_PREVIEW_HEIGHT = 1800;

/**
 * Vista previa de una página en la lista del cuaderno: papel, texto, tinta y
 * formas, a escala. La tinta vive en `note_canvas` (tabla aparte para que los
 * listados no la carguen), así que se pide solo para la página seleccionada.
 * Antes la vista previa mostraba únicamente `content_text`, y una página
 * escrita a mano en la tablet aparecía como «Página vacía».
 *
 * Se carga con next/dynamic y `ssr: false` (canvas y devicePixelRatio).
 */
export default function PagePreview({ noteId, contentText, paperType, paperSpacing }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const [loaded, setLoaded] = useState<{ noteId: string; ink: Ink | null } | null>(null);
  const ink = loaded?.noteId === noteId ? loaded.ink : (cache.get(noteId) ?? null);
  const loading = loaded?.noteId !== noteId && !cache.has(noteId);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('note_canvas')
      .select('strokes, objects, page_width, page_height')
      .eq('note_id', noteId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        // Sin conexión: se conserva lo que hubiera en caché (o solo el texto).
        if (error) return setLoaded({ noteId, ink: cache.get(noteId) ?? null });
        // Sin fila: nunca se dibujó en la página.
        const value: Ink | null = data
          ? {
              strokes: normalizeStrokes(data.strokes),
              objects: normalizeObjects(data.objects),
              pageWidth: normalizePageWidth(data.page_width),
              pageHeight: normalizePageHeight(data.page_height),
            }
          : null;
        cache.set(noteId, value);
        setLoaded({ noteId, ink: value });
      });
    return () => {
      cancelled = true;
    };
  }, [noteId, supabase]);

  // ── Escala: la hoja entera (también lo ampliado a la derecha) encaja en el contenedor ─
  const boxRef = useRef<HTMLDivElement>(null);
  const width = ink?.pageWidth ?? MIN_PAGE_WIDTH;
  const [boxWidth, setBoxWidth] = useState(480);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setBoxWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = Math.max(0.05, boxWidth / width);

  const height = Math.min(ink?.pageHeight ?? MAX_PREVIEW_HEIGHT, Math.round((MAX_PREVIEW_HEIGHT * width) / MIN_PAGE_WIDTH));
  const highlightRef = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const resolution = canvasResolution(width, height, scale);
    const hl = highlightRef.current && prepareCanvas(highlightRef.current, width, height, resolution);
    const ctx = inkRef.current && prepareCanvas(inkRef.current, width, height, resolution);
    for (const s of ink?.strokes ?? []) {
      if (s.tool === 'highlighter') {
        if (hl) drawStroke(hl, s);
      } else if (ctx) drawStroke(ctx, s);
    }
  }, [ink, width, height, scale]);

  const s = paperSpacing;
  const palette = PAPER_PALETTE.white;
  const empty = !contentText && !loading && (!ink || (ink.strokes.length === 0 && ink.objects.length === 0));

  return (
    <div ref={boxRef} className="relative flex-1 overflow-hidden" style={{ backgroundColor: palette.background }}>
      <div
        className="absolute left-0 top-0 origin-top-left pointer-events-none"
        style={{
          width,
          height,
          transform: `scale(${scale})`,
          ...paperBackground(paperType, s, { margin: paperType === 'ruled' }),
        }}
        aria-hidden
      >
        <canvas ref={highlightRef} className="absolute left-0 top-0" style={{ width, height, mixBlendMode: 'multiply' }} />
        {contentText && (
          <div
            className="absolute left-0 top-0 whitespace-pre-line"
            style={{
              // El texto con teclado vive en la columna de 960, como en la página.
              width: TEXT_COLUMN_WIDTH,
              paddingTop: s * 2,
              paddingLeft: paperType === 'ruled' ? MARGIN_X + 24 : 64,
              paddingRight: 64,
              color: palette.text,
              fontSize: Math.round(Math.min(26, Math.max(13, s * 0.56))),
              lineHeight: `${s}px`,
            }}
          >
            {contentText.slice(0, 2000)}
          </div>
        )}
        {ink?.objects.map((o) => (
          <div
            key={o.id}
            className="absolute"
            style={{
              left: o.x,
              top: o.y,
              width: o.width,
              height: o.height,
              transform: o.rotation ? `rotate(${o.rotation}deg)` : undefined,
              transformOrigin: '50% 50%',
            }}
          >
            <ObjectView object={o} paperText={palette.text} interactive={false} />
          </div>
        ))}
        <canvas ref={inkRef} className="absolute left-0 top-0" style={{ width, height }} />
      </div>
      {empty && <span className="absolute left-6 top-6 text-sm text-[#6c757d]">Página vacía.</span>}
      {loading && !contentText && (
        <span className="absolute left-6 top-6 text-sm text-[#6c757d]" role="status">
          Cargando vista previa…
        </span>
      )}
    </div>
  );
}
