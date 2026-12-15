'use client';

import {
  BarChart3,
  BringToFront,
  Copy,
  FunctionSquare,
  Grid3x3,
  PaintBucket,
  Pencil,
  Ratio,
  RotateCw,
  SendToBack,
  Shapes,
  SquarePen,
  Trash2,
  Type,
} from 'lucide-react';
import type { CanvasObject, LineStyle, ShapeKind } from '@/lib/types';
import { LINE_STYLES, LINE_STYLE_LABELS, MAX_STROKE_WIDTH, MIN_OBJECT_SIZE, MIN_STROKE_WIDTH, SHAPE_KINDS, SHAPE_LABELS, isLineKind } from '@/lib/canvas/objects';
import { arrowHeadPath, dashArray, shapePath } from '@/lib/canvas/shapes';
import { normalizeRotation } from '@/lib/canvas/transform';
import { cn } from '@/lib/utils';
import { ColorMenu } from '../../editor/ColorMenu';
import { BTN, Divider, Group, RibbonButton, RibbonPopover, keepFocus } from '../../editor/ribbon';
import { PAPER_PALETTE, type PaperColor } from '../../paper';
import type { ShapeStyle } from '../useInkSettings';

/** Miniatura de una forma para los menús, con los colores con los que saldrá. */
export function ShapeIcon({
  kind,
  size = 22,
  stroke = 'currentColor',
  fill = null,
}: {
  kind: ShapeKind;
  size?: number;
  stroke?: string;
  fill?: string | null;
}) {
  const line = isLineKind(kind);
  const w = size;
  const h = line ? size : size * 0.72;
  return (
    <svg width={w} height={size} viewBox={`-2 -2 ${w + 4} ${size + 4}`} aria-hidden>
      <g transform={`translate(0 ${(size - h) / 2})`}>
        {line ? (
          <g transform={`rotate(-30 ${w / 2} ${h / 2})`}>
            <path d={`M0 ${h / 2} L${kind === 'arrow' ? w - 5 : w} ${h / 2}`} stroke={stroke} strokeWidth={1.8} fill="none" />
            {kind === 'arrow' && <path d={arrowHeadPath(w, h, 1)} fill={stroke} />}
          </g>
        ) : (
          <path d={shapePath(kind, w, h)} stroke={stroke} strokeWidth={1.6} fill={fill ?? 'none'} strokeLinejoin="round" />
        )}
      </g>
    </svg>
  );
}

function LineStyleIcon({ style }: { style: LineStyle }) {
  return (
    <svg width={28} height={10} aria-hidden>
      <line x1={2} y1={5} x2={26} y2={5} stroke="currentColor" strokeWidth={2} strokeDasharray={dashArray(style, 2)} strokeLinecap={style === 'dotted' ? 'round' : 'butt'} />
    </svg>
  );
}

// ── Insertar: formas y gráficas ───────────────────────────────

interface InsertProps {
  placing: ShapeKind | null;
  onPlace: (kind: ShapeKind | null) => void;
  /** Estilo con el que nacerá la forma (se recuerda en los ajustes). */
  shapeStyle: ShapeStyle;
  onShapeStyle: (style: Partial<ShapeStyle>) => void;
  /** Fondo de las miniaturas: el del papel, donde se verán los colores. */
  paperColor: PaperColor;
  onInsertChart: () => void;
  onInsertCartesian: (withFunction: boolean) => void;
}

/** Grupo de la pestaña «Insertar» con las formas y las gráficas. */
export function InsertObjectsGroup({ placing, onPlace, shapeStyle, onShapeStyle, paperColor, onInsertChart, onInsertCartesian }: InsertProps) {
  return (
    <>
      <Group label="Formas">
        <RibbonPopover
          label="Insertar forma"
          width={252}
          active={!!placing}
          trigger={
            <span className="inline-flex items-center gap-1.5 text-sm">
              <Shapes size={16} /> Formas
            </span>
          }
        >
          {(close) => (
            <div>
              <div className="grid grid-cols-5 gap-1" role="group" aria-label="Formas">
                {SHAPE_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onMouseDown={keepFocus}
                    onClick={() => {
                      onPlace(k);
                      close();
                    }}
                    aria-label={SHAPE_LABELS[k]}
                    title={SHAPE_LABELS[k]}
                    aria-pressed={placing === k}
                    className={cn(
                      'flex items-center justify-center h-11 rounded-md border transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]',
                      placing === k
                        ? 'border-[var(--color-primary)] ring-1 ring-[var(--color-primary)]'
                        : 'border-[var(--color-gray-border)] hover:border-[var(--color-primary)]'
                    )}
                    style={{ backgroundColor: PAPER_PALETTE[paperColor].background }}
                  >
                    {/* El halo gris distingue un color igual al del papel (blanco sobre blanco). */}
                    <span className="[filter:drop-shadow(0_0_1px_#6c757d)]">
                      <ShapeIcon kind={k} stroke={shapeStyle.stroke} fill={shapeStyle.fill} />
                    </span>
                  </button>
                ))}
              </div>
              <div role="group" aria-label="Color de la forma" className="mt-2 pt-1 border-t border-[var(--color-gray-border)]">
                <div className="flex items-center justify-between gap-2 px-1 text-sm text-[var(--color-text)]">
                  Color del borde
                  <ColorMenu
                    label="Color del borde"
                    icon={<Pencil size={15} />}
                    value={shapeStyle.stroke}
                    onChange={(c) => onShapeStyle({ stroke: c })}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 px-1 text-sm text-[var(--color-text)]">
                  Color de relleno
                  <ColorMenu
                    label="Color de relleno"
                    icon={<PaintBucket size={15} />}
                    value={shapeStyle.fill}
                    onChange={(c) => onShapeStyle({ fill: c })}
                    onClear={() => onShapeStyle({ fill: null })}
                    clearLabel="Sin relleno"
                  />
                </div>
              </div>
              <p className="text-meta mt-2 px-1">Elige una forma y arrástrala sobre la página. Con Mayús queda proporcionada.</p>
            </div>
          )}
        </RibbonPopover>
        {placing && (
          <span className="inline-flex items-center gap-1 text-xs text-[var(--color-text-soft)]">
            Dibuja {SHAPE_LABELS[placing].toLowerCase()} en la página
            <button type="button" onClick={() => onPlace(null)} className="underline hover:text-[var(--color-text)] px-1">
              Cancelar
            </button>
          </span>
        )}
      </Group>

      <Divider />

      <Group label="Gráficas">
        <RibbonButton label="Gráfica de datos" onClick={onInsertChart} className="gap-1.5 px-2 text-sm">
          <BarChart3 size={16} /> Gráfica
        </RibbonButton>
        <RibbonButton label="Plano cartesiano" onClick={() => onInsertCartesian(false)} className="gap-1.5 px-2 text-sm">
          <Grid3x3 size={16} /> Plano
        </RibbonButton>
        <RibbonButton label="Gráfica de función y = f(x)" onClick={() => onInsertCartesian(true)} className="gap-1.5 px-2 text-sm">
          <FunctionSquare size={16} /> Función
        </RibbonButton>
      </Group>
    </>
  );
}

// ── Pestaña contextual del objeto seleccionado ────────────────

interface ObjectProps {
  object: CanvasObject;
  onChange: (next: CanvasObject) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onArrange: (where: 'front' | 'back') => void;
  onEditData: () => void;
  onEditText: () => void;
  /** Recuerda el estilo para las formas siguientes. */
  onStyleUsed: (style: Partial<ShapeStyle>) => void;
}

export function ObjectToolbar({ object, onChange, onDuplicate, onDelete, onArrange, onEditData, onEditText, onStyleUsed }: ObjectProps) {
  const text = 'gap-1.5 px-2 text-sm';

  const common = (
    <>
      <Group label="Organizar">
        <RibbonButton label="Girar 90°" onClick={() => onChange({ ...object, rotation: normalizeRotation(object.rotation + 90) })}>
          <RotateCw size={16} />
        </RibbonButton>
        <RibbonButton label="Traer al frente" onClick={() => onArrange('front')}>
          <BringToFront size={16} />
        </RibbonButton>
        <RibbonButton label="Enviar al fondo" onClick={() => onArrange('back')}>
          <SendToBack size={16} />
        </RibbonButton>
        <RibbonButton label="Duplicar" shortcut="Ctrl+D" onClick={onDuplicate}>
          <Copy size={16} />
        </RibbonButton>
      </Group>
      <Divider />
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={onDelete}
        className={cn(BTN, text, 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15')}
      >
        <Trash2 size={15} /> Eliminar
      </button>
    </>
  );

  if (object.type === 'image') {
    const { naturalWidth: nw, naturalHeight: nh } = object.data;
    const ratioKnown = nw > 0 && nh > 0;
    // Vuelve a la proporción de la imagen conservando el ancho y el centro.
    const restoreRatio = () => {
      const height = Math.max(MIN_OBJECT_SIZE, Math.round((object.width * nh) / nw));
      onChange({ ...object, height, y: Math.round(object.y + (object.height - height) / 2) });
    };
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span className="text-xs font-medium text-[var(--color-text-soft)] px-1">Imagen</span>
        <Group label="Tamaño">
          <RibbonButton
            label="Restablecer la proporción original"
            onClick={restoreRatio}
            disabled={!ratioKnown || Math.abs(object.width / object.height - nw / nh) < 0.005}
            className={text}
          >
            <Ratio size={16} /> Proporción original
          </RibbonButton>
        </Group>
        <span className="hidden pointer-fine:inline text-meta px-1">Arrastra las esquinas para redimensionar (Mayús deforma).</span>
        <Divider />
        {common}
      </div>
    );
  }

  if (object.type !== 'shape') {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <RibbonButton label={object.type === 'chart' ? 'Editar datos de la gráfica' : 'Editar ejes y funciones'} onClick={onEditData} className={text}>
          <SquarePen size={16} /> {object.type === 'chart' ? 'Editar datos' : 'Editar ejes y funciones'}
        </RibbonButton>
        <Divider />
        {common}
      </div>
    );
  }

  const d = object.data;
  const line = isLineKind(d.kind);
  const setData = (patch: Partial<typeof d>, remember = true) => {
    onChange({ ...object, data: { ...d, ...patch } });
    if (remember) {
      const { stroke, fill, strokeWidth, lineStyle } = { ...d, ...patch };
      onStyleUsed({ stroke, fill, strokeWidth, lineStyle });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <span className="text-xs font-medium text-[var(--color-text-soft)] px-1">{SHAPE_LABELS[d.kind]}</span>
      <Group label="Estilo">
        <ColorMenu label="Color del borde" icon={<Pencil size={15} />} value={d.stroke} onChange={(c) => setData({ stroke: c })} />
        {!line && (
          <ColorMenu
            label="Color de relleno"
            icon={<PaintBucket size={15} />}
            value={d.fill}
            onChange={(c) => setData({ fill: c })}
            onClear={() => setData({ fill: null })}
            clearLabel="Sin relleno"
          />
        )}
        <label className="flex items-center gap-2 text-xs text-[var(--color-text-soft)] px-1">
          Grosor
          <input
            type="range"
            min={MIN_STROKE_WIDTH}
            max={MAX_STROKE_WIDTH}
            step={0.5}
            value={d.strokeWidth}
            onChange={(e) => setData({ strokeWidth: Number(e.target.value) })}
            className="w-24 accent-[var(--color-primary)]"
          />
          <span className="tabular-nums w-10">{d.strokeWidth.toLocaleString('es-CO')} px</span>
        </label>
        <div role="radiogroup" aria-label="Estilo de línea" className="flex items-center gap-0.5">
          {LINE_STYLES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={d.lineStyle === s}
              aria-label={`Línea ${LINE_STYLE_LABELS[s].toLowerCase()}`}
              title={LINE_STYLE_LABELS[s]}
              onMouseDown={keepFocus}
              onClick={() => setData({ lineStyle: s })}
              className={cn(
                BTN,
                'px-1',
                d.lineStyle === s ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary)]' : 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
              )}
            >
              <LineStyleIcon style={s} />
            </button>
          ))}
        </div>
      </Group>
      {!line && (
        <>
          <Divider />
          <Group label="Texto">
            <RibbonButton label={d.text ? 'Editar texto' : 'Añadir texto'} onClick={onEditText} className={text}>
              <Type size={15} /> {d.text ? 'Editar texto' : 'Añadir texto'}
            </RibbonButton>
            <ColorMenu label="Color del texto" icon={<Type size={15} />} value={d.textColor} onChange={(c) => setData({ textColor: c }, false)} />
          </Group>
        </>
      )}
      <Divider />
      {common}
    </div>
  );
}
