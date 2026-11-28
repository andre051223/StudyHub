import { isTeamSlug, TEAM_STORAGE_KEY, type F1TeamSlug } from '@/lib/f1/teams';

/**
 * Aplica el acento de un equipo a la página, o el verde por defecto con null.
 *
 * Solo cambia el atributo `data-team` de <html>: los colores los pone la hoja
 * que genera `teamAccentCss()` en el layout raíz, así que el cambio es
 * instantáneo y respeta el tema claro u oscuro sin más código.
 */
export function applyTeamAttribute(team: F1TeamSlug | null): void {
  const root = document.documentElement;
  if (team && isTeamSlug(team)) root.dataset.team = team;
  else delete root.dataset.team;
}

/** Recuerda el equipo para que el script inicial lo aplique antes del primer render. */
export function persistTeam(team: F1TeamSlug | null): void {
  try {
    if (team) localStorage.setItem(TEAM_STORAGE_KEY, team);
    else localStorage.removeItem(TEAM_STORAGE_KEY);
  } catch {}
}

/** Al cerrar sesión: la pantalla de inicio de sesión vuelve al verde por defecto. */
export function clearTeam(): void {
  persistTeam(null);
  applyTeamAttribute(null);
}

/** Equipo guardado en este dispositivo (el último que se guardó en el perfil). */
export function readStoredTeam(): F1TeamSlug | null {
  try {
    const stored = localStorage.getItem(TEAM_STORAGE_KEY);
    return isTeamSlug(stored) ? stored : null;
  } catch {
    return null;
  }
}
