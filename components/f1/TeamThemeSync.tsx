'use client';

import { useEffect } from 'react';
import type { F1TeamSlug } from '@/lib/f1/teams';
import { applyTeamAttribute, persistTeam } from './teamTheme';

/**
 * Mantiene el acento de la app en el color del equipo favorito del perfil.
 *
 * El script inicial del layout raíz ya aplicó el equipo guardado en
 * localStorage antes del primer render; aquí se corrige con el valor real
 * de la base (otro dispositivo pudo cambiarlo) y se vuelve a guardar para la
 * próxima carga. No renderiza nada.
 */
export function TeamThemeSync({ team }: { team: F1TeamSlug | null }) {
  useEffect(() => {
    applyTeamAttribute(team);
    persistTeam(team);
  }, [team]);

  return null;
}
