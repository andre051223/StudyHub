import {
  Apple,
  Bed,
  Bike,
  BookOpen,
  Brain,
  Code,
  Coffee,
  Droplet,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  Languages,
  Leaf,
  Moon,
  Music,
  PenLine,
  Pill,
  Salad,
  Smile,
  Sprout,
  Sun,
  Target,
  type LucideIcon,
} from 'lucide-react';

/**
 * Iconos que se pueden elegir para un hábito. La base guarda el nombre (texto)
 * y no el componente; una lista cerrada evita importar todo lucide en el
 * cliente y que un nombre desconocido rompa el render.
 */
export const HABIT_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  sprout: { icon: Sprout, label: 'Brote' },
  droplet: { icon: Droplet, label: 'Agua' },
  'book-open': { icon: BookOpen, label: 'Lectura' },
  dumbbell: { icon: Dumbbell, label: 'Ejercicio' },
  footprints: { icon: Footprints, label: 'Caminar' },
  bike: { icon: Bike, label: 'Bicicleta' },
  moon: { icon: Moon, label: 'Descanso' },
  bed: { icon: Bed, label: 'Sueño' },
  sun: { icon: Sun, label: 'Mañana' },
  apple: { icon: Apple, label: 'Fruta' },
  salad: { icon: Salad, label: 'Alimentación' },
  coffee: { icon: Coffee, label: 'Café' },
  pill: { icon: Pill, label: 'Medicación' },
  brain: { icon: Brain, label: 'Mente' },
  heart: { icon: Heart, label: 'Salud' },
  smile: { icon: Smile, label: 'Ánimo' },
  leaf: { icon: Leaf, label: 'Naturaleza' },
  music: { icon: Music, label: 'Música' },
  'pen-line': { icon: PenLine, label: 'Escritura' },
  code: { icon: Code, label: 'Programación' },
  languages: { icon: Languages, label: 'Idiomas' },
  target: { icon: Target, label: 'Meta' },
  flame: { icon: Flame, label: 'Energía' },
};

export function habitIcon(name: string | null): LucideIcon {
  return (name && HABIT_ICONS[name]?.icon) || Sprout;
}

export const HABIT_COLORS = [
  '#67b31f', '#3b82f6', '#f97316', '#ef4444',
  '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b',
  '#6366f1', '#10b981', '#64748b', '#dc2626',
];

/**
 * Chips de días en el orden de la semana de la app, de domingo a sábado
 * (D L M M J V S). El valor es el de Date.getDay() y coincide con
 * `schedule_days`: 0 ya era domingo, así que no cambia ningún dato guardado.
 */
export const SCHEDULE_CHIPS = [
  { value: 0, letter: 'D', name: 'domingo' },
  { value: 1, letter: 'L', name: 'lunes' },
  { value: 2, letter: 'M', name: 'martes' },
  { value: 3, letter: 'M', name: 'miércoles' },
  { value: 4, letter: 'J', name: 'jueves' },
  { value: 5, letter: 'V', name: 'viernes' },
  { value: 6, letter: 'S', name: 'sábado' },
];

/** «Todos los días», «Lunes a viernes» o la lista de letras. */
export function scheduleSummary(days: number[]): string {
  const set = new Set(days);
  if (set.size === 7) return 'Todos los días';
  if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))) return 'Lunes a viernes';
  if (set.size === 2 && set.has(0) && set.has(6)) return 'Fines de semana';
  return SCHEDULE_CHIPS.filter((c) => set.has(c.value))
    .map((c) => c.name.slice(0, 3))
    .join(', ');
}

/** Número con coma decimal y sin ceros sobrantes: 1,5 · 8. */
export function formatHabitValue(value: number): string {
  return value.toLocaleString('es-CO', { maximumFractionDigits: 2 });
}
