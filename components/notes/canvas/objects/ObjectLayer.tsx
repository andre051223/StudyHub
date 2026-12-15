'use client';

import { useRef, useState } from 'react';
import type { CanvasObject, ShapeData, ShapeKind } from '@/lib/types';
import { createShape, isLine, isLineKind, MAX_SHAPE_TEXT, SHAPE_LABELS, CHART_LABELS } from '@/lib/canvas/objects';
import {
  HANDLE_SIGNS,
  lineEndpoints,
  lineFromEndpoints,
  resizeObject,
  rotationToward,
  translateObject,
  type Handle,
  type Point,
} from '@/lib/canvas/transform';
import { textArea } from '@/lib/canvas/shapes';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { EditMode } from '../NotePage';
import { ObjectView } from './ObjectView';

interface Props {
  objects: CanvasObject[];
  mode: EditMode;
  scale: number;
  paperText: string;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Cambio terminado de un objeto (entra en deshacer y se guarda). */
  onChange: (next: CanvasObject) => void;
  onCreate: (o: CanvasObject) => void;
  /** Doble clic en una gráfica: abrir su editor de datos. */
  onEdit: (id: string) => void;
  /** Forma que se va a dibujar arrastrando sobre la página. */
  placing: ShapeKind | null;
  shapeStyle: Partial<ShapeData>;
  /** Objeto cuyo texto se está editando (lo controla InkWorkspace). */
  editingTextId: string | null;
  onEditText: (id: string | null) => void;
  toLogical: (clientX: number, clientY: number) => Point;
}

type Drag =
  | { kind: 'move'; pointerId: number; start: Point; base: CanvasObject; moved: boolean }
  | { kind: 'resize'; pointerId: number; handle: Handle; base: CanvasObject }
  | { kind: 'rotate'; pointerId: number; base: CanvasObject }
  | { kind: 'endpoint'; pointerId: number; end: 0 | 1; base: CanvasObject }
  | { kind: 'create'; pointerId: number; start: Point; shape: ShapeKind };

/** Qué controlador se empieza a arrastrar. */
type HandleStart = { kind: 'resize'; handle: Handle } | { kind: 'rotate' } | { kind: 'endpoint'; end: 0 | 1 };

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HANDLE_CURSOR: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
};
const MOVE_THRESHOLD = 3;

/** Ajusta el ángulo de una recta a múltiplos de 15° (con Mayús). */
function snapEnd(a: Point, b: Point): Point {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const angle = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 12)) * (Math.PI / 12);
  return { x: a.x + Math.cos(angle) * len, y: a.y + Math.sin(angle) * len };
}

/** Nombre accesible de un objeto. */
export function objectLabel(o: CanvasObject): string {
  if (o.type === 'shape') return o.data.text ? `${SHAPE_LABELS[o.data.kind]}: ${o.data.text}` : SHAPE_LABELS[o.data.kind];
  if (o.type === 'chart') return `Gráfica de ${CHART_LABELS[o.data.chartType].toLowerCase()}${o.data.title ? `: ${o.data.title}` : ''}`;
  if (o.type === 'image') return o.data.alt ? `Imagen: ${o.data.alt}` : 'Imagen';
  return o.data.functions.length > 0 ? `Gráfica de función: ${o.data.functions.map((f) => `y = ${f.expression}`).join(', ')}` : 'Plano cartesiano';
}

/**
 * Capa de objetos de la página (formas y gráficas), entre el texto y la
 * tinta. En modo texto los objetos se seleccionan, mueven, redimensionan y
 * giran con controladores (lápiz, ratón o dedo); en modo dibujo no capturan
 * nada y se dibuja encima: los selecciona un toque con el dedo o el lazo (lo
 * resuelve NotePage) y aquí solo se marca su contorno.
 *
 * Mientras se arrastra, el cambio vive en `draft` y solo se confirma al
 * soltar: así cada gesto es un único paso de deshacer.
 */
export function ObjectLayer({
  objects,
  mode,
  scale,
  paperText,
  selectedId,
  onSelect,
  onChange,
  onCreate,
  onEdit,
  placing,
  shapeStyle,
  editingTextId,
  onEditText,
  toLogical,
}: Props) {
  const [draft, setDraft] = useState<CanvasObject | null>(null);
  const draftRef = useRef<CanvasObject | null>(null);
  const drag = useRef<Drag | null>(null);
  const coarse = useMediaQuery('(pointer: coarse)');
  const interactive = mode === 'text' && !placing;

  function setDraftBoth(o: CanvasObject | null) {
    draftRef.current = o;
    setDraft(o);
  }

  function capture(e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // El puntero ya se levantó (evento atrasado): el arrastre termina en su pointerup.
    }
    // El cursor del texto no debe quedarse parpadeando ni recibir Supr.
    if (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable) document.activeElement.blur();
  }

  function startMove(e: React.PointerEvent, o: CanvasObject) {
    if (!interactive || e.button > 0) return;
    if (editingTextId === o.id) return;
    capture(e);
    onSelect(o.id);
    drag.current = { kind: 'move', pointerId: e.pointerId, start: toLogical(e.clientX, e.clientY), base: o, moved: false };
  }

  function startHandle(e: React.PointerEvent, o: CanvasObject, d: HandleStart) {
    capture(e);
    drag.current = { ...d, pointerId: e.pointerId, base: o } as Drag;
  }

  /** Extremo de una línea: cuál de los dos va en data-end. */
  function onEndpointDown(e: React.PointerEvent<HTMLElement>) {
    const o = objects.find((x) => x.id === selectedId);
    if (!o) return;
    startHandle(e, o, { kind: 'endpoint', end: e.currentTarget.dataset.end === '1' ? 1 : 0 });
  }

  function startCreate(e: React.PointerEvent) {
    if (!placing) return;
    capture(e);
    const p = toLogical(e.clientX, e.clientY);
    drag.current = { kind: 'create', pointerId: e.pointerId, start: p, shape: placing };
    setDraftBoth(createShape(placing, { x: p.x, y: p.y, width: 0, height: 0 }, shapeStyle));
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const p = toLogical(e.clientX, e.clientY);
    if (d.kind === 'move') {
      const dx = p.x - d.start.x;
      const dy = p.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * scale < MOVE_THRESHOLD) return;
      d.moved = true;
      setDraftBoth(translateObject(d.base, dx, dy));
    } else if (d.kind === 'resize') {
      // Las esquinas de una imagen conservan su proporción (con Mayús se
      // deforma); los lados la estiran en un solo eje.
      const keep =
        d.base.type === 'image' ? !e.shiftKey : e.shiftKey || (d.base.type === 'chart' && d.base.data.chartType === 'pie');
      setDraftBoth({ ...d.base, ...resizeObject(d.base, d.handle, p, keep) } as CanvasObject);
    } else if (d.kind === 'rotate') {
      setDraftBoth({ ...d.base, rotation: rotationToward(d.base, p, e.shiftKey) } as CanvasObject);
    } else if (d.kind === 'endpoint') {
      const [a, b] = lineEndpoints(d.base);
      const fixed = d.end === 0 ? b : a;
      const moving = e.shiftKey ? snapEnd(fixed, p) : p;
      const box = d.end === 0 ? lineFromEndpoints(moving, fixed) : lineFromEndpoints(fixed, moving);
      setDraftBoth({ ...d.base, ...box } as CanvasObject);
    } else if (d.kind === 'create') {
      const current = draftRef.current;
      if (!current) return;
      if (isLineKind(d.shape)) {
        setDraftBoth({ ...current, ...lineFromEndpoints(d.start, e.shiftKey ? snapEnd(d.start, p) : p) } as CanvasObject);
      } else {
        let w = p.x - d.start.x;
        let h = p.y - d.start.y;
        if (e.shiftKey) {
          const side = Math.max(Math.abs(w), Math.abs(h));
          w = Math.sign(w || 1) * side;
          h = Math.sign(h || 1) * side;
        }
        setDraftBoth({
          ...current,
          x: Math.min(d.start.x, d.start.x + w),
          y: Math.min(d.start.y, d.start.y + h),
          width: Math.abs(w),
          height: Math.abs(h),
        } as CanvasObject);
      }
    }
  }

  function onUp(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    const result = draftRef.current;
    setDraftBoth(null);
    if (e.type === 'pointercancel' || !result) return;

    if (d.kind === 'create') {
      const tiny = isLineKind(d.shape) ? result.width * scale < 8 : Math.max(result.width, result.height) * scale < 8;
      if (tiny) {
        // Un toque sin arrastrar inserta la forma con un tamaño por defecto.
        const w = 160;
        const h = isLineKind(d.shape) ? 0 : d.shape === 'star' || d.shape === 'ellipse' ? 120 : 100;
        onCreate({ ...result, x: d.start.x - w / 2, y: d.start.y - h / 2, width: w, height: h, rotation: 0 } as CanvasObject);
      } else {
        onCreate(result);
      }
      return;
    }
    if (d.kind === 'move' && !d.moved) return;
    onChange(result);
  }

  const handleSize = (coarse ? 22 : 12) / scale;
  const shown = objects.map((o) => (draft && o.id === draft.id ? draft : o));
  const creating = draft && !objects.some((o) => o.id === draft.id) ? draft : null;
  const selected = shown.find((o) => o.id === selectedId) ?? null;
  const sharedHandlers = { onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp };

  return (
    <div className="absolute inset-0" style={{ pointerEvents: 'none' }} data-object-layer>
      {[...shown, ...(creating ? [creating] : [])].map((o) => {
        const editingText = editingTextId === o.id;
        const boxHit = o.type !== 'shape';
        return (
          <div
            key={o.id}
            data-canvas-object={o.id}
            role={interactive ? 'button' : undefined}
            aria-label={interactive ? objectLabel(o) : undefined}
            aria-pressed={interactive ? selectedId === o.id : undefined}
            tabIndex={interactive ? 0 : undefined}
            onKeyDown={(e) => {
              if (interactive && (e.key === 'Enter' || e.key === ' ') && selectedId !== o.id) {
                e.preventDefault();
                onSelect(o.id);
              }
            }}
            className="absolute"
            style={{
              left: o.x,
              top: o.y,
              width: o.width,
              height: o.height,
              transform: o.rotation ? `rotate(${o.rotation}deg)` : undefined,
              transformOrigin: '50% 50%',
              pointerEvents: interactive && boxHit ? 'auto' : 'none',
              cursor: interactive ? 'move' : undefined,
              touchAction: interactive ? 'none' : undefined,
            }}
            onPointerDown={(e) => startMove(e, o)}
            onDoubleClick={() => {
              if (!interactive) return;
              if (o.type === 'shape') {
                if (!isLine(o)) onEditText(o.id);
              } else if (o.type !== 'image') onEdit(o.id);
            }}
            {...sharedHandlers}
          >
            <ObjectView object={o} paperText={paperText} interactive={interactive} hideText={editingText} />
            {editingText && o.type === 'shape' && <ShapeTextEditor object={o} onDone={(text) => {
              onEditText(null);
              if (text !== o.data.text) onChange({ ...o, data: { ...o.data, text } });
            }} />}
          </div>
        );
      })}

      {/* Controladores del objeto seleccionado */}
      {interactive && selected && !editingTextId && (
        <div
          // Los controladores sobresalen del objeto: sin esta marca NotePage
          // los tomaba por papel y el lápiz dibujaba en vez de girar o
          // redimensionar.
          data-canvas-object={selected.id}
          className="absolute"
          style={{
            left: selected.x,
            top: selected.y,
            width: selected.width,
            height: selected.height,
            transform: selected.rotation ? `rotate(${selected.rotation}deg)` : undefined,
            transformOrigin: '50% 50%',
            pointerEvents: 'none',
          }}
        >
          {isLine(selected) ? (
            ([0, 1] as const).map((end) => (
              <span
                key={end}
                role="slider"
                aria-label={end === 0 ? 'Extremo inicial de la línea' : 'Extremo final de la línea'}
                aria-valuenow={0}
                className="absolute rounded-full bg-white border-2 border-[var(--color-primary)]"
                style={{
                  width: handleSize,
                  height: handleSize,
                  left: (end === 0 ? 0 : selected.width) - handleSize / 2,
                  top: -handleSize / 2,
                  borderWidth: 2 / scale,
                  pointerEvents: 'auto',
                  cursor: 'crosshair',
                  touchAction: 'none',
                }}
                data-end={end}
                onPointerDown={onEndpointDown}
                {...sharedHandlers}
              />
            ))
          ) : (
            <>
              <span
                aria-hidden
                className="absolute inset-0 border-[var(--color-primary)] border-dashed"
                style={{ borderWidth: 1.5 / scale }}
              />
              <span
                aria-hidden
                className="absolute left-1/2 bg-[var(--color-primary)]"
                style={{ width: 1.5 / scale, height: 24 / scale, top: -24 / scale, marginLeft: -0.75 / scale }}
              />
              <span
                role="slider"
                aria-label="Girar"
                aria-valuemin={-180}
                aria-valuemax={180}
                aria-valuenow={Math.round(selected.rotation)}
                className="absolute rounded-full bg-[var(--color-primary)] border-white"
                style={{
                  width: handleSize,
                  height: handleSize,
                  left: selected.width / 2 - handleSize / 2,
                  top: -24 / scale - handleSize,
                  borderWidth: 2 / scale,
                  pointerEvents: 'auto',
                  cursor: 'grab',
                  touchAction: 'none',
                }}
                onPointerDown={(e) => startHandle(e, selected, { kind: 'rotate' })}
                {...sharedHandlers}
              />
              {HANDLES.map((h) => {
                const [sx, sy] = HANDLE_SIGNS[h];
                return (
                  <span
                    key={h}
                    aria-hidden
                    className="absolute bg-white border-[var(--color-primary)] rounded-sm"
                    style={{
                      width: handleSize,
                      height: handleSize,
                      left: ((sx + 1) / 2) * selected.width - handleSize / 2,
                      top: ((sy + 1) / 2) * selected.height - handleSize / 2,
                      borderWidth: 2 / scale,
                      borderStyle: 'solid',
                      pointerEvents: 'auto',
                      cursor: HANDLE_CURSOR[h],
                      touchAction: 'none',
                    }}
                    onPointerDown={(e) => startHandle(e, selected, { kind: 'resize', handle: h })}
                    {...sharedHandlers}
                  />
                );
              })}
            </>
          )}
        </div>
      )}

      {/* «Solo dibujo»: el seleccionado solo se señala, sin controladores que
          capturen el lápiz o el dedo. Las líneas tienen alto 0: el marco va
          un poco por fuera. */}
      {mode === 'draw' && selected && !placing && !editingTextId && (
        <span
          aria-hidden
          data-object-outline
          className="absolute border-[var(--color-primary)] border-dashed rounded-sm"
          style={{
            left: selected.x - 8 / scale,
            top: selected.y - 8 / scale,
            width: selected.width + 16 / scale,
            height: selected.height + 16 / scale,
            borderWidth: 2 / scale,
            transform: selected.rotation ? `rotate(${selected.rotation}deg)` : undefined,
            transformOrigin: '50% 50%',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Colocación de una forma nueva: arrastrar para dibujarla. */}
      {/* En todos los modos: también en «Solo dibujo» el lápiz coloca la forma. */}
      {placing && (
        <div
          className="absolute inset-0"
          style={{ pointerEvents: 'auto', cursor: 'crosshair', touchAction: 'none' }}
          aria-label={`Dibuja ${SHAPE_LABELS[placing].toLowerCase()} arrastrando sobre la página`}
          data-canvas-object="placing"
          onPointerDown={startCreate}
          {...sharedHandlers}
        />
      )}
    </div>
  );
}

/** Editor del texto interior de una forma, sobre la propia forma. */
function ShapeTextEditor({ object, onDone }: { object: Extract<CanvasObject, { type: 'shape' }>; onDone: (text: string) => void }) {
  const [text, setText] = useState(object.data.text);
  const area = textArea(object.data.kind, object.width, object.height);
  // Se confirma al perder el foco. NotePage fuerza ese blur antes de
  // deseleccionar la forma, para que el texto no se pierda al desmontar.
  const done = useRef(false);
  function finish() {
    if (done.current) return;
    done.current = true;
    onDone(text);
  }
  return (
    <textarea
      autoFocus
      value={text}
      maxLength={MAX_SHAPE_TEXT}
      onChange={(e) => setText(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) (e.currentTarget as HTMLTextAreaElement).blur();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label="Texto de la forma"
      placeholder="Escribe…"
      className="absolute resize-none bg-transparent text-center outline-none"
      style={{
        left: area.x,
        top: area.y,
        width: area.width,
        height: area.height,
        color: object.data.textColor,
        fontSize: 16,
        lineHeight: 1.3,
        pointerEvents: 'auto',
        // Centrado vertical aproximado: el textarea no centra por sí solo.
        paddingTop: Math.max(0, area.height / 2 - 12),
      }}
    />
  );
}
