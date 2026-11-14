import { createElement } from 'react';
import { habitIcon } from './habitIcons';

/**
 * Icono de un hábito a partir del nombre guardado en la base. Con
 * `createElement` y no `<Icon />`: el componente sale de una tabla estática
 * (HABIT_ICONS), no se crea en el render, pero la regla
 * react-hooks/static-components no puede saberlo.
 */
export function HabitIcon({ name, size = 16 }: { name: string | null; size?: number }) {
  return createElement(habitIcon(name), { size, 'aria-hidden': true });
}
