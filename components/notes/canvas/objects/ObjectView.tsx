'use client';

import { memo, useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';
import type { CanvasObject, CartesianData, ChartData, ImageData, ShapeData } from '@/lib/types';
import { CHART_COLORS, isLineKind } from '@/lib/canvas/objects';
import { arrowHeadPath, arrowInset, dashArray, shapePath, textArea } from '@/lib/canvas/shapes';
import { compileExpression, sampleFunction } from '@/lib/math/expression';

/** Medio alto de la zona sensible de una línea (para poder tocarla). */
export const LINE_HIT = 10;

interface Props {
  object: CanvasObject;
  /** Color del texto del papel: ejes, etiquetas y leyendas lo usan. */
  paperText: string;
  /** Recibe clics (modo texto). En modo dibujo los objetos no capturan nada. */
  interactive: boolean;
  /** Mientras se edita el texto de la forma, no se pinta encima del editor. */
  hideText?: boolean;
}

/**
 * Dibuja un objeto dentro de su caja sin rotar (0, 0)–(width, height). La
 * posición y la rotación las aplica el contenedor (ObjectLayer).
 */
export const ObjectView = memo(function ObjectView({ object, paperText, interactive, hideText }: Props) {
  if (object.type === 'shape') return <ShapeView data={object.data} width={object.width} height={object.height} interactive={interactive} hideText={hideText} />;
  if (object.type === 'chart') return <ChartView data={object.data} width={object.width} height={object.height} paperText={paperText} />;
  if (object.type === 'image') return <ImageView data={object.data} />;
  return <CartesianView id={object.id} data={object.data} width={object.width} height={object.height} paperText={paperText} />;
});

// ── Formas ────────────────────────────────────────────────────

export function ShapeView({
  data,
  width,
  height,
  interactive,
  hideText,
}: {
  data: ShapeData;
  width: number;
  height: number;
  interactive: boolean;
  hideText?: boolean;
}) {
  const line = isLineKind(data.kind);
  // Las líneas tienen alto 0: el SVG se extiende LINE_HIT por encima y por
  // debajo para que se puedan tocar.
  const h = line ? LINE_HIT * 2 : height;
  const top = line ? -LINE_HIT : 0;
  const inset = data.kind === 'arrow' ? arrowInset(data.strokeWidth) : 0;
  const d = line ? `M0 ${LINE_HIT} L${Math.max(0, width - inset)} ${LINE_HIT}` : shapePath(data.kind, width, height);
  const dash = dashArray(data.lineStyle, data.strokeWidth);
  // Sin relleno, solo el borde recibe clics: así se puede escribir dentro de
  // un rectángulo vacío que enmarca un texto.
  const hitEvents = interactive ? (data.fill || data.text ? 'visiblePainted' : 'stroke') : 'none';
  const area = textArea(data.kind, width, height);

  return (
    <>
      <svg
        width={width}
        height={h}
        viewBox={`0 0 ${Math.max(width, 0.01)} ${Math.max(h, 0.01)}`}
        // El <svg> en HTML recibe clics en toda su caja: se desactiva y solo la
        // zona sensible del trazo (o del relleno) los recibe.
        style={{ position: 'absolute', left: 0, top, overflow: 'visible', pointerEvents: 'none' }}
        aria-hidden
      >
        {/* Zona sensible ancha y transparente alrededor del trazo. */}
        <path
          d={line ? `M0 ${LINE_HIT} L${width} ${LINE_HIT}` : d}
          fill={data.fill || data.text ? 'transparent' : 'none'}
          stroke="transparent"
          strokeWidth={Math.max(16, data.strokeWidth + 12)}
          style={{ pointerEvents: hitEvents }}
        />
        <path
          d={d}
          fill={line ? 'none' : (data.fill ?? 'none')}
          stroke={data.stroke}
          strokeWidth={data.strokeWidth}
          strokeDasharray={dash}
          strokeLinecap={data.lineStyle === 'dotted' ? 'round' : 'butt'}
          strokeLinejoin="round"
          style={{ pointerEvents: 'none' }}
        />
        {data.kind === 'arrow' && (
          <path d={arrowHeadPath(width, LINE_HIT * 2, data.strokeWidth)} fill={data.stroke} style={{ pointerEvents: 'none' }} />
        )}
      </svg>
      {!line && data.text && !hideText && (
        <div
          className="absolute flex items-center justify-center text-center overflow-hidden"
          style={{
            left: area.x,
            top: area.y,
            width: area.width,
            height: area.height,
            color: data.textColor,
            fontSize: 16,
            lineHeight: 1.3,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            pointerEvents: 'none',
          }}
        >
          {data.text}
        </div>
      )}
    </>
  );
}

// ── Imágenes ──────────────────────────────────────────────────

/**
 * La imagen llena su caja: la proporción la cuida el redimensionado (las
 * esquinas la conservan). No se puede arrastrar como archivo ni seleccionar:
 * los gestos son de ObjectLayer.
 */
export function ImageView({ data }: { data: ImageData }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- origen arbitrario (pegado de la web) y tamaño libre: next/image no aplica
    <img
      src={data.src}
      alt={data.alt}
      draggable={false}
      decoding="async"
      className="absolute inset-0 w-full h-full select-none"
      style={{ objectFit: 'fill', pointerEvents: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
    />
  );
}

// ── Gráficas de datos ─────────────────────────────────────────

const TITLE_HEIGHT = 30;

export function ChartView({ data, width, height, paperText }: { data: ChartData; width: number; height: number; paperText: string }) {
  const rows = useMemo(
    () =>
      data.rows.map((r) => ({
        label: r.label,
        ...Object.fromEntries(data.series.map((_, i) => [`s${i}`, r.values[i] ?? 0])),
        // La circular no admite negativos.
        pie: Math.max(0, r.values[0] ?? 0),
      })),
    [data.rows, data.series]
  );
  const titleH = data.title ? TITLE_HEIGHT : 0;
  const w = Math.max(80, width);
  const h = Math.max(60, height - titleH);
  const axis = { stroke: paperText, strokeOpacity: 0.45, tick: { fill: paperText, fontSize: 12, fillOpacity: 0.8 } };
  const legend = data.showLegend ? <Legend wrapperStyle={{ color: paperText, fontSize: 12 }} /> : null;
  const margin = { top: 8, right: 16, left: 0, bottom: 4 };

  let chart: React.ReactNode;
  if (rows.length === 0) {
    chart = (
      <div className="flex items-center justify-center text-sm" style={{ width: w, height: h, color: paperText, opacity: 0.6 }}>
        Sin datos: edita la gráfica para añadir filas.
      </div>
    );
  } else if (data.chartType === 'pie') {
    chart = (
      <PieChart width={w} height={h}>
        <Pie
          data={rows}
          dataKey="pie"
          nameKey="label"
          outerRadius={Math.max(20, Math.min(w, h) / 2 - (data.showLegend ? 34 : 18))}
          isAnimationActive={false}
          label={{ fill: paperText, fontSize: 12 }}
          stroke="none"
        >
          {rows.map((r, i) => (
            <Cell key={i} fill={i === 0 ? data.series[0].color : CHART_COLORS[i % CHART_COLORS.length]} />
          ))}
        </Pie>
        {legend}
      </PieChart>
    );
  } else if (data.chartType === 'line') {
    chart = (
      <LineChart width={w} height={h} data={rows} margin={margin}>
        <CartesianGrid stroke={paperText} strokeOpacity={0.12} strokeDasharray="3 3" />
        <XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={40} />
        {data.series.map((s, i) => (
          <Line key={i} dataKey={`s${i}`} name={s.name} stroke={s.color} strokeWidth={2.5} dot={{ r: 3, fill: s.color }} isAnimationActive={false} />
        ))}
        {legend}
      </LineChart>
    );
  } else {
    chart = (
      <BarChart width={w} height={h} data={rows} margin={margin}>
        <CartesianGrid stroke={paperText} strokeOpacity={0.12} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={40} />
        {data.series.map((s, i) => (
          <Bar key={i} dataKey={`s${i}`} name={s.name} fill={s.color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        ))}
        {legend}
      </BarChart>
    );
  }

  return (
    <div className="absolute inset-0" style={{ pointerEvents: 'none' }}>
      {data.title && (
        <div
          className="text-center font-semibold truncate px-2"
          style={{ height: TITLE_HEIGHT, lineHeight: `${TITLE_HEIGHT}px`, color: paperText, fontSize: 16 }}
        >
          {data.title}
        </div>
      )}
      {chart}
    </div>
  );
}

// ── Plano cartesiano ──────────────────────────────────────────

const PAD = 26;

/** Cada cuántos pasos de la cuadrícula se escribe una etiqueta (≥ 28 px). */
function labelEvery(pxPerStep: number): number {
  return Math.max(1, Math.ceil(28 / Math.max(pxPerStep, 0.0001)));
}

function fmt(n: number): string {
  return Number(n.toPrecision(6)).toLocaleString('es-CO', { maximumFractionDigits: 3 });
}

export function CartesianView({
  id,
  data,
  width,
  height,
  paperText,
}: {
  id: string;
  data: CartesianData;
  width: number;
  height: number;
  paperText: string;
}) {
  const { xMin, xMax, yMin, yMax, xStep, yStep } = data;
  const plotW = Math.max(10, width - PAD * 2);
  const plotH = Math.max(10, height - PAD * 2);
  const sx = (x: number) => PAD + ((x - xMin) / (xMax - xMin)) * plotW;
  const sy = (y: number) => PAD + plotH - ((y - yMin) / (yMax - yMin)) * plotH;
  // Los ejes van en 0 si cabe en el rango; si no, en el borde.
  const axisX = Math.min(Math.max(0, yMin), yMax);
  const axisY = Math.min(Math.max(0, xMin), xMax);

  // ObjectView está memorizado: esto solo se recalcula si cambia el objeto.
  const curves = data.functions.map((f) => {
        const compiled = compileExpression(f.expression);
        if (!compiled.ok) return { color: f.color, paths: [] as string[] };
        const segments = sampleFunction(compiled.fn, xMin, xMax, yMin, yMax, Math.min(800, Math.max(200, Math.round(plotW))));
        return {
          color: f.color,
          paths: segments.map((seg) => seg.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${sx(x).toFixed(1)} ${sy(Math.max(yMin - (yMax - yMin), Math.min(yMax + (yMax - yMin), y))).toFixed(1)}`).join(' ')),
        };
      });

  const xLines: number[] = [];
  const yLines: number[] = [];
  const firstX = Math.ceil(xMin / xStep) * xStep;
  for (let x = firstX, i = 0; x <= xMax + 1e-9 && i < 200; x += xStep, i++) xLines.push(Number(x.toPrecision(10)));
  const firstY = Math.ceil(yMin / yStep) * yStep;
  for (let y = firstY, i = 0; y <= yMax + 1e-9 && i < 200; y += yStep, i++) yLines.push(Number(y.toPrecision(10)));
  const everyX = labelEvery((plotW / (xMax - xMin)) * xStep);
  const everyY = labelEvery((plotH / (yMax - yMin)) * yStep);
  const clipId = `plot-${id}`;

  return (
    <svg width={width} height={height} style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }} aria-hidden>
      <defs>
        <clipPath id={clipId}>
          <rect x={PAD} y={PAD} width={plotW} height={plotH} />
        </clipPath>
      </defs>
      {data.showGrid && (
        <g stroke={paperText} strokeOpacity={0.14} strokeWidth={1}>
          {xLines.map((x) => (
            <line key={`x${x}`} x1={sx(x)} x2={sx(x)} y1={PAD} y2={PAD + plotH} />
          ))}
          {yLines.map((y) => (
            <line key={`y${y}`} x1={PAD} x2={PAD + plotW} y1={sy(y)} y2={sy(y)} />
          ))}
        </g>
      )}
      <g stroke={paperText} strokeOpacity={0.75} strokeWidth={1.5}>
        <line x1={PAD} x2={PAD + plotW} y1={sy(axisX)} y2={sy(axisX)} />
        <line x1={sx(axisY)} x2={sx(axisY)} y1={PAD} y2={PAD + plotH} />
      </g>
      <g fill={paperText} fillOpacity={0.75}>
        <path d={`M${PAD + plotW + 8} ${sy(axisX)} l-8 -4 v8 Z`} />
        <path d={`M${sx(axisY)} ${PAD - 8} l-4 8 h8 Z`} />
      </g>
      <g fill={paperText} fillOpacity={0.8} fontSize={11} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {xLines.map((x, i) =>
          i % everyX === 0 && Math.abs(x - axisY) > 1e-9 ? (
            <text key={`lx${x}`} x={sx(x)} y={Math.min(PAD + plotH + 16, sy(axisX) + 15)} textAnchor="middle">
              {fmt(x)}
            </text>
          ) : null
        )}
        {yLines.map((y, i) =>
          i % everyY === 0 && Math.abs(y - axisX) > 1e-9 ? (
            <text key={`ly${y}`} x={Math.max(PAD - 4, sx(axisY) - 5)} y={sy(y) + 4} textAnchor="end">
              {fmt(y)}
            </text>
          ) : null
        )}
        <text x={PAD + plotW + 10} y={sy(axisX) - 6} fontStyle="italic" fontSize={13}>
          x
        </text>
        <text x={sx(axisY) + 7} y={PAD - 4} fontStyle="italic" fontSize={13}>
          y
        </text>
      </g>
      <g clipPath={`url(#${clipId})`} fill="none" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round">
        {curves.map((c, i) => c.paths.map((d, j) => <path key={`${i}-${j}`} d={d} stroke={c.color} />))}
      </g>
    </svg>
  );
}
