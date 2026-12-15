'use client';

import { useId } from 'react';
import {
  Bell,
  BellOff,
  HeartPulse,
  Moon,
  Paintbrush,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Tags,
  Target,
  Timer,
  Volume2,
} from 'lucide-react';
import type { Category } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useSidebarState, useTheme, type SidebarState, type Theme } from '@/hooks/useHtmlPreference';
import { useSoundEnabled } from '@/hooks/useSoundPreference';
import { useActiveBreakPreference } from '@/hooks/useActiveBreakPreference';
import { MAX_BREAK_MINUTES, MIN_BREAK_MINUTES } from '@/lib/active-break';
import { CategoriesClient } from '@/components/categories/CategoriesClient';
import { StudyGoalsForm } from '@/components/timer/StudyGoalsForm';
import { PomodoroSettingsForm } from '@/components/timer/PomodoroSettingsForm';
import { useTimer } from '@/components/timer/TimerProvider';

interface Props {
  categories: Category[];
  dailyGoal: number;
  weeklyGoal: number;
}

const SECTIONS = [
  { id: 'apariencia', label: 'Apariencia' },
  { id: 'categorias', label: 'Categorías' },
  { id: 'metas', label: 'Metas de estudio' },
  { id: 'pomodoro', label: 'Pomodoro' },
  { id: 'sonido', label: 'Sonido' },
  { id: 'pausa-activa', label: 'Pausa activa' },
] as const;

/**
 * Pantalla de Configuración.
 *
 * Los controles de Apariencia escriben las mismas preferencias que la barra
 * lateral (`useTheme`, `useSidebarState` de hooks/useHtmlPreference.ts, con
 * las claves `studyhub_theme` y `studyhub_sidebar`), así que cambiar el tema o
 * el estado de la barra aquí o allí actualiza ambos al momento.
 */
export function SettingsClient({ categories, dailyGoal, weeklyGoal }: Props) {
  const [theme, setTheme] = useTheme();
  const [sidebar, setSidebar] = useSidebarState();
  const [soundOn, setSoundOn] = useSoundEnabled();
  const activeBreak = useActiveBreakPreference();
  const breakMinutesId = useId();
  // Los ajustes del Pomodoro viven en el reloj global (TimerProvider): al
  // guardarlos aquí se le pasan para que la próxima tanda ya los use.
  const { pomodoro, setPomodoro } = useTimer();

  return (
    <div className="space-y-6">
      {/* Índice de secciones: cada una tiene ancla propia (/configuracion#metas). */}
      <nav aria-label="Secciones de Configuración" className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--color-gray-border)] text-[var(--color-text-soft)] hover:border-[var(--color-primary)] hover:text-[var(--color-text)] transition-colors"
          >
            {s.label}
          </a>
        ))}
      </nav>

      <Section
        id="apariencia"
        icon={Paintbrush}
        title="Apariencia"
        description="Se guarda en este navegador."
      >
        <div className="bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-card)] p-5 space-y-6">
          <SegmentedChoice<Theme>
            legend="Tema"
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: 'Claro', icon: Sun },
              { value: 'dark', label: 'Oscuro', icon: Moon },
            ]}
          />
          <SegmentedChoice<SidebarState>
            legend="Barra lateral"
            hint="En pantallas pequeñas la navegación se abre como panel desde el botón de menú."
            value={sidebar}
            onChange={setSidebar}
            options={[
              { value: 'expanded', label: 'Normal', icon: PanelLeftClose },
              { value: 'collapsed', label: 'Contraída', icon: PanelLeftOpen },
            ]}
          />
        </div>
      </Section>

      <Section
        id="categorias"
        icon={Tags}
        title="Categorías"
        description="Organiza tus tareas y sesiones de estudio por materias o áreas."
      >
        <CategoriesClient initialCategories={categories} />
      </Section>

      <Section
        id="metas"
        icon={Target}
        title="Metas de estudio"
        description="Minutos que quieres estudiar cada día y cada semana. El progreso se ve en Tiempo de estudio."
      >
        <div className="bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-card)] p-5">
          <StudyGoalsForm dailyGoal={dailyGoal} weeklyGoal={weeklyGoal} idPrefix="settings-goals" />
        </div>
      </Section>

      <Section
        id="pomodoro"
        icon={Timer}
        title="Pomodoro"
        description="Duración de los bloques de foco y de los descansos, y cuántos bloques hay antes del descanso largo."
      >
        <div className="bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-card)] p-5">
          <PomodoroSettingsForm value={pomodoro} onSaved={setPomodoro} idPrefix="settings-pomodoro" />
        </div>
      </Section>

      <Section
        id="sonido"
        icon={Volume2}
        title="Sonido"
        description="Se guarda en este navegador."
      >
        <div className="bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-card)] p-5">
          <Switch
            checked={soundOn}
            onChange={setSoundOn}
            label="Sonido al terminar una sesión"
            hint="Suena una campana cuando termina el tiempo. La notificación del navegador no cambia."
            iconOn={Bell}
            iconOff={BellOff}
          />
        </div>
      </Section>

      <Section
        id="pausa-activa"
        icon={HeartPulse}
        title="Pausa activa"
        description="Se guarda en este navegador."
      >
        <div className="bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-card)] p-5 space-y-5">
          <Switch
            checked={activeBreak.enabled}
            onChange={activeBreak.setEnabled}
            label="Alerta de pausa activa"
            hint="Propone un ejercicio breve al completar 45 minutos de Trabajo profundo o una tanda de Pomodoro."
            iconOn={HeartPulse}
            iconOff={HeartPulse}
          />
          <div className={activeBreak.enabled ? undefined : 'opacity-50'}>
            <div className="flex items-baseline justify-between gap-4">
              <label htmlFor={breakMinutesId} className="text-sm font-medium text-[var(--color-text)]">
                Duración de la pausa
              </label>
              <output htmlFor={breakMinutesId} className="text-sm tabular-nums text-[var(--color-text-soft)]">
                {activeBreak.minutes} min
              </output>
            </div>
            <input
              id={breakMinutesId}
              type="range"
              min={MIN_BREAK_MINUTES}
              max={MAX_BREAK_MINUTES}
              step={1}
              value={activeBreak.minutes}
              disabled={!activeBreak.enabled}
              onChange={(e) => activeBreak.setMinutes(Number(e.target.value))}
              aria-valuetext={`${activeBreak.minutes} minutos`}
              className="mt-1 h-9 pointer-coarse:h-11 w-full accent-[var(--color-primary)] disabled:cursor-not-allowed"
            />
          </div>
        </div>
      </Section>
    </div>
  );
}

// ── Piezas ──────────────────────────────────────────────────────────────

function Section({
  id,
  icon: Icon,
  title,
  description,
  children,
}: {
  id: string;
  icon: React.ElementType;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const headingId = `${id}-titulo`;
  return (
    // scroll-mt: al entrar por el ancla, el título no queda bajo la barra superior móvil.
    <section id={id} aria-labelledby={headingId} className="scroll-mt-[calc(var(--app-topbar-h)+1rem)] space-y-3">
      <div className="flex items-start gap-2.5">
        <Icon size={18} strokeWidth={2.25} aria-hidden className="mt-0.5 shrink-0 text-[var(--color-primary)]" />
        <div className="min-w-0">
          <h2 id={headingId} className="heading-section text-[var(--color-text)]">
            {title}
          </h2>
          {description && <p className="text-meta">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  icon: React.ElementType;
}

/**
 * Control segmentado sobre radios nativos: las flechas, Tab y el lector de
 * pantalla funcionan sin código propio. El radio va oculto visualmente y la
 * etiqueta pinta el estado y el foco.
 */
function SegmentedChoice<T extends string>({
  legend,
  hint,
  value,
  onChange,
  options,
}: {
  legend: string;
  hint?: string;
  value: T;
  onChange: (value: T) => void;
  options: ChoiceOption<T>[];
}) {
  const name = useId();
  const hintId = `${name}-hint`;
  return (
    <fieldset aria-describedby={hint ? hintId : undefined}>
      <legend className="text-sm font-medium text-[var(--color-text)] mb-2">{legend}</legend>
      <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--color-gray-light)]">
        {options.map(({ value: optionValue, label, icon: Icon }) => {
          const checked = optionValue === value;
          return (
            <label
              key={optionValue}
              className={cn(
                'relative flex items-center gap-2 min-h-9 pointer-coarse:min-h-11 px-4 rounded-md text-sm font-medium cursor-pointer select-none transition-colors duration-150',
                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-primary)]',
                checked
                  ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-sm'
                  : 'text-[var(--color-text-soft)] hover:text-[var(--color-text)]'
              )}
            >
              <input
                type="radio"
                name={name}
                value={optionValue}
                checked={checked}
                onChange={() => onChange(optionValue)}
                className="sr-only"
              />
              <Icon
                size={16}
                strokeWidth={2.25}
                aria-hidden
                className={checked ? 'text-[var(--color-primary)]' : undefined}
              />
              {label}
            </label>
          );
        })}
      </div>
      {hint && (
        <p id={hintId} className="mt-2 text-xs text-[var(--color-gray-mid)]">
          {hint}
        </p>
      )}
    </fieldset>
  );
}

function Switch({
  checked,
  onChange,
  label,
  hint,
  iconOn: IconOn,
  iconOff: IconOff,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  iconOn: React.ElementType;
  iconOff: React.ElementType;
}) {
  const id = useId();
  const Icon = checked ? IconOn : IconOff;
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        <Icon
          size={18}
          strokeWidth={2.25}
          aria-hidden
          className={cn('mt-0.5 shrink-0', checked ? 'text-[var(--color-primary)]' : 'text-[var(--color-gray-mid)]')}
        />
        <div className="min-w-0">
          <label htmlFor={id} className="block text-sm font-medium text-[var(--color-text)] cursor-pointer">
            {label}
          </label>
          {hint && (
            <p id={`${id}-hint`} className="text-xs text-[var(--color-gray-mid)]">
              {hint}
            </p>
          )}
        </div>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex shrink-0 items-center w-11 h-6 rounded-full transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-[var(--color-surface)]',
          checked ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-gray-border)]'
        )}
      >
        <span
          aria-hidden
          className={cn(
            'inline-block w-5 h-5 rounded-full shadow transition-transform duration-150',
            checked ? 'translate-x-[22px] bg-[var(--color-on-primary)]' : 'translate-x-0.5 bg-[var(--color-surface)]'
          )}
        />
      </button>
    </div>
  );
}
