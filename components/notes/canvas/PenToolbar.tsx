'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Eraser,
  Feather,
  Highlighter,
  Lasso,
  Pen,
  Pencil,
  Redo2,
  Ruler,
  Scissors,
  Settings2,
  Star,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { InkTool } from '@/lib/types';
import { INK_COLORS, MAX_SIZE, MIN_SIZE, TOOL_LABELS, isInkTool, supportsOpacity, type DrawTool } from '@/lib/ink/tools';
import { flattenTriples, type Triple } from '@/lib/ink/points';
import { cn } from '@/lib/utils';
import { drawStroke, prepareCanvas } from './render';
import type { InkSettings } from './useInkSettings';

interface Props {
  settings: InkSettings;
  update: (patch: Partial<InkSettings> | ((s: InkSettings) => Partial<InkSettings>)) => void;
  pickColor: (color: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  selectionCount: number;
  onRecolorSelection: (color: string) => void;
}

const TOOL_ICONS: Record<DrawTool, LucideIcon> = {
  pen: Pen,
  pencil: Pencil,
  calligraphy: Feather,
  marker: Brush,
  highlighter: Highlighter,
  'eraser-stroke': Eraser,
  'eraser-area': Scissors,
  lasso: Lasso,
};

const TOOLS: DrawTool[] = ['pen', 'pencil', 'calligraphy', 'marker', 'highlighter', 'eraser-stroke', 'eraser-area', 'lasso'];

/** Botón de la cinta: 36 px con ratón, 44 px con pantalla táctil o lápiz. */
const BTN =
  'inline-flex items-center justify-center shrink-0 rounded-lg h-9 min-w-9 pointer-coarse:h-11 pointer-coarse:min-w-11 transition-colors';

/**
 * Pestaña «Dibujar»: lápices, borradores, lazo, color, grosor, opacidad,
 * favoritos, regla, deshacer/rehacer y ajustes del lápiz.
 */
export function PenToolbar({
  settings,
  update,
  pickColor,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  selectionCount,
  onRecolorSelection,
}: Props) {
  const [editingFavorites, setEditingFavorites] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const tool = settings.tool;
  const inkTool: InkTool | null = isInkTool(tool) ? tool : null;
  const isEraser = tool === 'eraser-stroke' || tool === 'eraser-area';

  function chooseColor(color: string) {
    if (selectionCount > 0) onRecolorSelection(color);
    pickColor(color);
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {/* Herramientas */}
      <div role="radiogroup" aria-label="Herramienta" className="flex items-center gap-0.5">
        {TOOLS.map((t) => {
          const Icon = TOOL_ICONS[t];
          const active = tool === t;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={TOOL_LABELS[t]}
              title={TOOL_LABELS[t]}
              onClick={() => update({ tool: t })}
              className={cn(
                BTN,
                active ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
              )}
            >
              <Icon size={17} />
            </button>
          );
        })}
      </div>

      <Divider />

      {/* Favoritos */}
      <div className="flex items-center gap-1" role="group" aria-label="Lápices favoritos">
        {settings.favorites.map((fav, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              if (editingFavorites || !fav) {
                if (!inkTool) return;
                update((s) => {
                  const favorites = [...s.favorites];
                  favorites[i] = { tool: inkTool, color: s.color, size: s.sizes[inkTool] };
                  return { favorites };
                });
                setEditingFavorites(false);
                return;
              }
              update((s) => ({ tool: fav.tool, color: fav.color, sizes: { ...s.sizes, [fav.tool]: fav.size } }));
            }}
            aria-label={
              fav
                ? `${editingFavorites ? 'Guardar el lápiz actual en la ranura' : 'Usar favorito'} ${i + 1}: ${TOOL_LABELS[fav.tool]}, ${fav.size} px`
                : `Guardar el lápiz actual en la ranura ${i + 1}`
            }
            title={fav ? `${TOOL_LABELS[fav.tool]} · ${fav.size} px` : 'Ranura vacía'}
            className={cn(
              BTN,
              'border',
              editingFavorites ? 'border-dashed border-[var(--color-primary)]' : 'border-[var(--color-gray-border)]',
              'hover:bg-[var(--color-gray-light)]'
            )}
          >
            {fav ? (
              <span
                className="block rounded-full"
                style={{
                  backgroundColor: fav.color,
                  width: Math.max(6, Math.min(20, fav.size + 4)),
                  height: Math.max(6, Math.min(20, fav.size + 4)),
                  opacity: fav.tool === 'highlighter' ? 0.5 : 1,
                  boxShadow: fav.color.toLowerCase() === '#ffffff' ? 'inset 0 0 0 1px #cbd5e1' : undefined,
                }}
              />
            ) : (
              <span className="text-xs text-[var(--color-gray-mid)]">+</span>
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setEditingFavorites((v) => !v)}
          aria-pressed={editingFavorites}
          disabled={!inkTool}
          title="Guardar el lápiz actual en una ranura"
          aria-label="Guardar el lápiz actual en una ranura de favoritos"
          className={cn(
            BTN,
            editingFavorites ? 'text-[var(--color-primary)] bg-[#67b31f1a]' : 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]',
            'disabled:opacity-40'
          )}
        >
          <Star size={16} />
        </button>
      </div>

      <Divider />

      {/* Color */}
      {!isEraser && (
        <div className="flex items-center gap-2">
          <div className="grid grid-cols-8 gap-1" role="radiogroup" aria-label={selectionCount > 0 ? 'Color de la selección' : 'Color'}>
            {INK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={settings.color.toLowerCase() === c}
                aria-label={`Color ${c}`}
                onClick={() => chooseColor(c)}
                className={cn(
                  'w-5 h-5 pointer-coarse:w-7 pointer-coarse:h-7 rounded-full transition-transform',
                  settings.color.toLowerCase() === c
                    ? 'ring-2 ring-offset-1 ring-[var(--color-text)] ring-offset-[var(--color-surface)]'
                    : 'hover:scale-110'
                )}
                style={{ backgroundColor: c, boxShadow: c === '#ffffff' ? 'inset 0 0 0 1px #cbd5e1' : undefined }}
              />
            ))}
          </div>
          <input
            type="color"
            value={settings.color}
            onChange={(e) => chooseColor(e.target.value)}
            aria-label="Color personalizado"
            title="Color personalizado"
            className="w-8 h-8 pointer-coarse:w-11 pointer-coarse:h-11 rounded cursor-pointer border border-[var(--color-gray-border)] bg-transparent"
          />
          {settings.recentColors.length > 0 && (
            <div className="flex items-center gap-1" role="group" aria-label="Colores recientes">
              <span className="text-[10px] text-[var(--color-gray-mid)]">Recientes</span>
              {settings.recentColors.slice(0, 6).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => chooseColor(c)}
                  aria-label={`Color reciente ${c}`}
                  className="w-5 h-5 pointer-coarse:w-7 pointer-coarse:h-7 rounded-full hover:scale-110 transition-transform"
                  style={{ backgroundColor: c, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.12)' }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Grosor y opacidad */}
      {inkTool && (
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-[var(--color-text-soft)]">
            Grosor
            <input
              type="range"
              min={MIN_SIZE}
              max={MAX_SIZE}
              step={0.5}
              value={settings.sizes[inkTool]}
              onChange={(e) => update((s) => ({ sizes: { ...s.sizes, [inkTool]: Number(e.target.value) } }))}
              className="w-24 accent-[var(--color-primary)]"
            />
            <span className="tabular-nums w-10">{settings.sizes[inkTool].toLocaleString('es-CO')} px</span>
          </label>
          <StrokePreview tool={inkTool} settings={settings} />
          {supportsOpacity(inkTool) && (
            <label className="flex items-center gap-2 text-xs text-[var(--color-text-soft)]">
              Opacidad
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={settings.opacities[inkTool]}
                onChange={(e) => update((s) => ({ opacities: { ...s.opacities, [inkTool]: Number(e.target.value) } }))}
                className="w-20 accent-[var(--color-primary)]"
              />
              <span className="tabular-nums w-9">{Math.round(settings.opacities[inkTool] * 100)} %</span>
            </label>
          )}
        </div>
      )}
      {isEraser && (
        <label className="flex items-center gap-2 text-xs text-[var(--color-text-soft)]">
          Tamaño del borrador
          <input
            type="range"
            min={4}
            max={80}
            step={2}
            value={settings.eraserSize}
            onChange={(e) => update({ eraserSize: Number(e.target.value) })}
            className="w-24 accent-[var(--color-primary)]"
          />
          <span className="tabular-nums w-10">{settings.eraserSize} px</span>
        </label>
      )}

      <Divider />

      {/* Regla, deshacer, rehacer, ajustes */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => update((s) => ({ ruler: !s.ruler }))}
          aria-pressed={settings.ruler}
          aria-label="Regla: trazos rectos"
          title="Regla: trazos rectos"
          className={cn(
            BTN,
            settings.ruler ? 'bg-[#67b31f1a] text-[var(--color-primary)]' : 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]'
          )}
        >
          <Ruler size={17} />
        </button>
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Deshacer (Ctrl+Z)"
          title="Deshacer (Ctrl+Z)"
          className={cn(BTN, 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] disabled:opacity-40')}
        >
          <Undo2 size={17} />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Rehacer (Ctrl+Y)"
          title="Rehacer (Ctrl+Y)"
          className={cn(BTN, 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] disabled:opacity-40')}
        >
          <Redo2 size={17} />
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            aria-expanded={showSettings}
            aria-label="Ajustes del lápiz"
            title="Ajustes del lápiz"
            className={cn(BTN, 'text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)]')}
          >
            <Settings2 size={17} />
          </button>
          {showSettings && (
            <div className="absolute right-0 top-full mt-1 z-40 w-72 rounded-lg border border-[var(--color-gray-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card-hover)] p-3 space-y-3">
              <label className="flex items-start gap-2 text-sm text-[var(--color-text)]">
                <input
                  type="checkbox"
                  checked={settings.penOnly === true}
                  onChange={(e) => update({ penOnly: e.target.checked })}
                  className="mt-1 accent-[var(--color-primary)]"
                />
                <span>
                  Dibujar solo con el lápiz
                  <span className="block text-meta">El dedo desplaza y hace zoom con pellizco. Se activa solo al detectar un lápiz.</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm text-[var(--color-text)]">
                <input
                  type="checkbox"
                  checked={settings.autoSwitch}
                  onChange={(e) => update({ autoSwitch: e.target.checked })}
                  className="mt-1 accent-[var(--color-primary)]"
                />
                <span>
                  Pasar a dibujo al tocar con el lápiz
                  <span className="block text-meta">Si escribes con teclado y tocas la página con el lápiz, empieza a dibujar.</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm text-[var(--color-text)]">
                <input
                  type="checkbox"
                  checked={settings.shapeRecognition}
                  onChange={(e) => update({ shapeRecognition: e.target.checked })}
                  className="mt-1 accent-[var(--color-primary)]"
                />
                <span>
                  Convertir en forma
                  <span className="block text-meta">Dibuja una línea, rectángulo, elipse o triángulo y deja el lápiz quieto medio segundo al terminar.</span>
                </span>
              </label>
              <p className="text-meta">El botón lateral o el extremo borrador del lápiz borran mientras los mantienes.</p>
            </div>
          )}
        </div>
      </div>

      {selectionCount > 0 && (
        <span className="text-xs text-[var(--color-text-soft)]">
          {selectionCount} {selectionCount === 1 ? 'trazo seleccionado' : 'trazos seleccionados'} · el color se aplica a la selección
        </span>
      )}
    </div>
  );
}

function Divider() {
  return <span aria-hidden className="w-px h-6 bg-[var(--color-gray-border)]" />;
}

const SAMPLE: Triple[] = Array.from({ length: 24 }, (_, i) => {
  const t = i / 23;
  return [6 + t * 68, 14 + Math.sin(t * Math.PI * 2) * 7, 0.3 + 0.6 * Math.sin(t * Math.PI)];
});

/** Vista previa del trazo con la herramienta, color, grosor y opacidad actuales. */
function StrokePreview({ tool, settings }: { tool: InkTool; settings: InkSettings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = prepareCanvas(canvas, 80, 28, window.devicePixelRatio || 1);
    if (!ctx) return;
    drawStroke(ctx, {
      id: 'preview',
      tool,
      color: settings.color,
      size: settings.sizes[tool],
      opacity: supportsOpacity(tool) ? settings.opacities[tool] : 1,
      points: flattenTriples(SAMPLE),
    });
  }, [tool, settings.color, settings.sizes, settings.opacities]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="rounded border border-[var(--color-gray-border)] bg-white"
      style={{ width: 80, height: 28 }}
    />
  );
}
