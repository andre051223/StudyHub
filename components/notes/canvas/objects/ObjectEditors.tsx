'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { CartesianData, ChartData, ChartType } from '@/lib/types';
import {
  CHART_COLORS,
  CHART_LABELS,
  CHART_TYPES,
  MAX_CHART_ROWS,
  MAX_CHART_SERIES,
  MAX_FUNCTIONS,
  MAX_LABEL,
  normalizeCartesianData,
} from '@/lib/canvas/objects';
import { compileExpression } from '@/lib/math/expression';
import { Modal } from '@/components/shared/Modal';
import { cn } from '@/lib/utils';
import { CartesianView, ChartView } from './ObjectView';

/** La vista previa se pinta sobre papel blanco, como quedará en la página. */
const PREVIEW_TEXT = '#1a1a1a';

const INPUT =
  'h-9 pointer-coarse:h-11 px-2.5 text-sm rounded-md border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] min-w-0';
const SMALL_BTN =
  'inline-flex items-center gap-1.5 h-9 pointer-coarse:h-11 px-2.5 rounded-md text-sm text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] disabled:opacity-40 disabled:pointer-events-none';
const ICON_BTN =
  'inline-flex items-center justify-center w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 shrink-0 rounded-md text-[var(--color-gray-mid)] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/15 disabled:opacity-30 disabled:pointer-events-none';

/** «0,5», «-3» o «1.25» → número; vacío o inválido → null. */
export function parseDecimal(value: string): number | null {
  const v = value.trim().replace(',', '.');
  if (v === '' || v === '-' || v === '.') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function show(n: number): string {
  return String(n).replace('.', ',');
}

function Footer({ onCancel, onSave, disabled }: { onCancel: () => void; onSave: () => void; disabled?: boolean }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button type="button" onClick={onCancel} className="h-10 px-4 rounded-lg text-sm text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]">
        Cancelar
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={disabled}
        className="h-10 px-4 rounded-lg text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display hover:bg-[var(--color-primary-dark)] disabled:opacity-50"
      >
        Guardar
      </button>
    </div>
  );
}

// ── Gráfica de datos ──────────────────────────────────────────

interface ChartDraft {
  chartType: ChartType;
  title: string;
  showLegend: boolean;
  series: { name: string; color: string }[];
  rows: { label: string; values: string[] }[];
}

function toDraft(d: ChartData): ChartDraft {
  return { ...d, rows: d.rows.map((r) => ({ label: r.label, values: r.values.map(show) })) };
}

function fromDraft(d: ChartDraft): ChartData {
  return {
    ...d,
    title: d.title.trim(),
    series: d.series.map((s, i) => ({ ...s, name: s.name.trim() || `Serie ${i + 1}` })),
    rows: d.rows.map((r) => ({ label: r.label.trim(), values: d.series.map((_, i) => parseDecimal(r.values[i] ?? '') ?? 0) })),
  };
}

export function ChartEditorModal({ data, onClose, onSave }: { data: ChartData; onClose: () => void; onSave: (d: ChartData) => void }) {
  const [draft, setDraft] = useState<ChartDraft>(() => toDraft(data));
  const set = (patch: Partial<ChartDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const pie = draft.chartType === 'pie';
  const invalid = draft.rows.some((r) => r.values.some((v, i) => i < draft.series.length && v.trim() !== '' && parseDecimal(v) === null));

  function setRow(i: number, patch: Partial<ChartDraft['rows'][number]>) {
    set({ rows: draft.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  }

  return (
    <Modal open onClose={onClose} title="Editar gráfica" description="Los cambios se ven en la vista previa; se guardan al pulsar Guardar.">
      <div className="space-y-4">
        <div className="rounded-lg border border-[var(--color-gray-border)] bg-white overflow-hidden mx-auto relative" style={{ width: 440, maxWidth: '100%', height: 250 }}>
          <ChartView data={fromDraft(draft)} width={440} height={250} paperText={PREVIEW_TEXT} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Tipo de gráfica" className="inline-flex rounded-lg border border-[var(--color-gray-border)] p-0.5">
            {CHART_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={draft.chartType === t}
                onClick={() => set({ chartType: t })}
                className={cn(
                  'h-8 pointer-coarse:h-10 px-3 rounded-md text-sm',
                  draft.chartType === t ? 'bg-[var(--color-primary)] text-[var(--color-on-primary)]' : 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
                )}
              >
                {CHART_LABELS[t]}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm text-[var(--color-text)]">
            <input type="checkbox" checked={draft.showLegend} onChange={(e) => set({ showLegend: e.target.checked })} className="accent-[var(--color-primary)]" />
            Leyenda
          </label>
        </div>

        <label className="block">
          <span className="block text-xs text-[var(--color-text-soft)] mb-1">Título</span>
          <input className={cn(INPUT, 'w-full')} value={draft.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} />
        </label>

        {!pie && (
          <fieldset>
            <legend className="text-xs text-[var(--color-text-soft)] mb-1">Series</legend>
            <div className="space-y-1.5">
              {draft.series.map((s, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="color"
                    value={s.color}
                    onChange={(e) => set({ series: draft.series.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) })}
                    aria-label={`Color de ${s.name || `la serie ${i + 1}`}`}
                    className="w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 rounded border border-[var(--color-gray-border)] bg-transparent cursor-pointer shrink-0"
                  />
                  <input
                    className={cn(INPUT, 'flex-1')}
                    value={s.name}
                    maxLength={MAX_LABEL}
                    aria-label={`Nombre de la serie ${i + 1}`}
                    onChange={(e) => set({ series: draft.series.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                  />
                  <button
                    type="button"
                    className={ICON_BTN}
                    disabled={draft.series.length <= 1}
                    aria-label={`Quitar la serie ${s.name || i + 1}`}
                    onClick={() =>
                      set({
                        series: draft.series.filter((_, j) => j !== i),
                        rows: draft.rows.map((r) => ({ ...r, values: r.values.filter((_, j) => j !== i) })),
                      })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className={SMALL_BTN}
              disabled={draft.series.length >= MAX_CHART_SERIES}
              onClick={() =>
                set({
                  series: [...draft.series, { name: `Serie ${draft.series.length + 1}`, color: CHART_COLORS[draft.series.length % CHART_COLORS.length] }],
                  rows: draft.rows.map((r) => ({ ...r, values: [...r.values, '0'] })),
                })
              }
            >
              <Plus size={14} /> Añadir serie
            </button>
          </fieldset>
        )}

        <fieldset>
          <legend className="text-xs text-[var(--color-text-soft)] mb-1">
            Datos ({draft.rows.length} de {MAX_CHART_ROWS} filas){pie ? ' · la circular usa la primera serie y no admite negativos' : ''}
          </legend>
          <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
            {draft.rows.map((r, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  className={cn(INPUT, 'flex-1')}
                  value={r.label}
                  maxLength={MAX_LABEL}
                  placeholder="Etiqueta"
                  aria-label={`Etiqueta de la fila ${i + 1}`}
                  onChange={(e) => setRow(i, { label: e.target.value })}
                />
                {(pie ? draft.series.slice(0, 1) : draft.series).map((s, k) => {
                  const bad = (r.values[k] ?? '').trim() !== '' && parseDecimal(r.values[k] ?? '') === null;
                  return (
                    <input
                      key={k}
                      className={cn(INPUT, 'w-20 text-right tabular-nums', bad && 'border-red-500 focus:ring-red-500')}
                      inputMode="decimal"
                      value={r.values[k] ?? ''}
                      aria-label={`${s.name}, fila ${r.label || i + 1}`}
                      aria-invalid={bad || undefined}
                      onChange={(e) => setRow(i, { values: r.values.map((v, j) => (j === k ? e.target.value : v)) })}
                    />
                  );
                })}
                <button type="button" className={ICON_BTN} aria-label={`Quitar la fila ${r.label || i + 1}`} onClick={() => set({ rows: draft.rows.filter((_, j) => j !== i) })}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className={SMALL_BTN}
            disabled={draft.rows.length >= MAX_CHART_ROWS}
            onClick={() => set({ rows: [...draft.rows, { label: '', values: draft.series.map(() => '0') }] })}
          >
            <Plus size={14} /> Añadir fila
          </button>
          {invalid && <p className="text-xs text-red-600 dark:text-red-400 mt-1">Hay valores que no son números.</p>}
        </fieldset>

        <Footer onCancel={onClose} onSave={() => onSave(fromDraft(draft))} disabled={invalid} />
      </div>
    </Modal>
  );
}

// ── Plano cartesiano y funciones ──────────────────────────────

type RangeKey = 'xMin' | 'xMax' | 'yMin' | 'yMax' | 'xStep' | 'yStep';
const RANGE_FIELDS: { key: RangeKey; label: string }[] = [
  { key: 'xMin', label: 'x mínima' },
  { key: 'xMax', label: 'x máxima' },
  { key: 'xStep', label: 'Paso en x' },
  { key: 'yMin', label: 'y mínima' },
  { key: 'yMax', label: 'y máxima' },
  { key: 'yStep', label: 'Paso en y' },
];

export function CartesianEditorModal({
  data,
  onClose,
  onSave,
}: {
  data: CartesianData;
  onClose: () => void;
  onSave: (d: CartesianData) => void;
}) {
  const [ranges, setRanges] = useState<Record<RangeKey, string>>(
    () => Object.fromEntries(RANGE_FIELDS.map(({ key }) => [key, show(data[key])])) as Record<RangeKey, string>
  );
  const [showGrid, setShowGrid] = useState(data.showGrid);
  const [functions, setFunctions] = useState(data.functions);

  const parsed = Object.fromEntries(RANGE_FIELDS.map(({ key }) => [key, parseDecimal(ranges[key])])) as Record<RangeKey, number | null>;
  let rangeError: string | null = null;
  if (RANGE_FIELDS.some(({ key }) => parsed[key] === null)) rangeError = 'Completa todos los rangos con números.';
  else if (parsed.xMin! >= parsed.xMax!) rangeError = 'La x mínima debe ser menor que la máxima.';
  else if (parsed.yMin! >= parsed.yMax!) rangeError = 'La y mínima debe ser menor que la máxima.';
  else if (parsed.xStep! <= 0 || parsed.yStep! <= 0) rangeError = 'Los pasos de la cuadrícula deben ser mayores que 0.';

  const errors = functions.map((f) => (f.expression.trim() ? compileExpression(f.expression) : null)).map((r) => (r && !r.ok ? r.error : null));
  const result = normalizeCartesianData({
    ...(rangeError ? data : parsed),
    showGrid,
    functions: functions.filter((f, i) => f.expression.trim() && !errors[i]),
  });

  return (
    <Modal open onClose={onClose} title="Editar plano cartesiano" description="Rangos de los ejes, cuadrícula y funciones y = f(x).">
      <div className="space-y-4">
        <div className="rounded-lg border border-[var(--color-gray-border)] bg-white overflow-hidden mx-auto relative" style={{ width: 300, height: 300 }}>
          <CartesianView id="preview" data={result} width={300} height={300} paperText={PREVIEW_TEXT} />
        </div>

        <fieldset>
          <legend className="text-xs text-[var(--color-text-soft)] mb-1">Ejes</legend>
          <div className="grid grid-cols-3 gap-2">
            {RANGE_FIELDS.map(({ key, label }) => (
              <label key={key} className="block">
                <span className="block text-xs text-[var(--color-text-soft)] mb-0.5">{label}</span>
                <input
                  className={cn(INPUT, 'w-full tabular-nums', parsed[key] === null && 'border-red-500')}
                  inputMode="decimal"
                  value={ranges[key]}
                  onChange={(e) => setRanges((r) => ({ ...r, [key]: e.target.value }))}
                />
              </label>
            ))}
          </div>
          {rangeError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{rangeError}</p>}
          <label className="mt-2 flex items-center gap-2 text-sm text-[var(--color-text)]">
            <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} className="accent-[var(--color-primary)]" />
            Mostrar cuadrícula
          </label>
        </fieldset>

        <fieldset>
          <legend className="text-xs text-[var(--color-text-soft)] mb-1">Funciones ({functions.length} de {MAX_FUNCTIONS})</legend>
          <div className="space-y-2">
            {functions.map((f, i) => (
              <div key={i}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={f.color}
                    onChange={(e) => setFunctions((fs) => fs.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))}
                    aria-label={`Color de la función ${i + 1}`}
                    className="w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 rounded border border-[var(--color-gray-border)] bg-transparent cursor-pointer shrink-0"
                  />
                  <span className="text-sm italic text-[var(--color-text-soft)] shrink-0">y =</span>
                  <input
                    className={cn(INPUT, 'flex-1 font-mono', errors[i] && 'border-red-500 focus:ring-red-500')}
                    value={f.expression}
                    maxLength={200}
                    placeholder="x^2 - 3"
                    spellCheck={false}
                    autoCapitalize="off"
                    aria-label={`Función ${i + 1}`}
                    aria-invalid={errors[i] ? true : undefined}
                    onChange={(e) => setFunctions((fs) => fs.map((x, j) => (j === i ? { ...x, expression: e.target.value } : x)))}
                  />
                  <button type="button" className={ICON_BTN} aria-label={`Quitar la función ${i + 1}`} onClick={() => setFunctions((fs) => fs.filter((_, j) => j !== i))}>
                    <Trash2 size={15} />
                  </button>
                </div>
                {errors[i] && <p className="text-xs text-red-600 dark:text-red-400 mt-0.5 ml-11">{errors[i]}</p>}
              </div>
            ))}
          </div>
          <button
            type="button"
            className={SMALL_BTN}
            disabled={functions.length >= MAX_FUNCTIONS}
            onClick={() => setFunctions((fs) => [...fs, { expression: '', color: CHART_COLORS[(fs.length + 1) % CHART_COLORS.length] }])}
          >
            <Plus size={14} /> Añadir función
          </button>
          <p className="text-meta mt-1">
            Usa x, + − × ÷ ^, paréntesis y funciones como sin, cos, tan, sqrt, abs, ln, log o exp. Constantes: pi y e. Puedes escribir 2x o 3sin(x).
          </p>
        </fieldset>

        <Footer onCancel={onClose} onSave={() => onSave(result)} disabled={!!rangeError || errors.some(Boolean)} />
      </div>
    </Modal>
  );
}
