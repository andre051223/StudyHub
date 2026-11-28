import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  DARK_SURFACES,
  DEFAULT_ACCENT,
  F1_TEAM_SLUGS,
  F1_TEAMS,
  findTeam,
  fitContrast,
  HEX_COLOR,
  isTeamSlug,
  LIGHT_SURFACES,
  MIN_ACCENT_CONTRAST,
  pickOnAccent,
  teamAccentCss,
} from './teams';

/** Distancia perceptual CIE76 (ΔE) entre dos colores. */
function deltaE(a: string, b: string): number {
  const lab = (hex: string) => {
    const [r, g, b2] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const x = (r * 0.4124 + g * 0.3576 + b2 * 0.1805) / 0.95047;
    const y = r * 0.2126 + g * 0.7152 + b2 * 0.0722;
    const z = (r * 0.0193 + g * 0.1192 + b2 * 0.9505) / 1.08883;
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  };
  const p = lab(a);
  const q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

describe('F1_TEAMS', () => {
  it('tiene los 11 equipos de 2026 con slugs únicos', () => {
    expect(F1_TEAMS).toHaveLength(11);
    expect(new Set(F1_TEAMS.map((t) => t.slug)).size).toBe(11);
    expect(F1_TEAMS.map((t) => t.slug)).toEqual([...F1_TEAM_SLUGS]);
  });

  it('los slugs coinciden con el CHECK de la migración 012', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/012_profile_f1.sql'), 'utf8');
    const block = sql.match(/favorite_team IN \(([\s\S]*?)\)/);
    expect(block).not.toBeNull();
    const slugs = [...block![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(slugs.sort()).toEqual([...F1_TEAM_SLUGS].sort());
  });

  it('cada logo existe: el SVG en public/teams/ o el icono de simple-icons', async () => {
    const icons = (await import('simple-icons')) as unknown as Record<string, { path?: string }>;
    for (const t of F1_TEAMS) {
      if (t.logo.source === 'file') {
        expect(existsSync(join(process.cwd(), 'public', t.logo.src)), `falta ${t.logo.src}`).toBe(true);
      } else {
        expect(icons[t.logo.icon]?.path, `falta ${t.logo.icon} en simple-icons`).toBeTruthy();
      }
    }
  });

  it('todos los colores son hexadecimales válidos', () => {
    for (const t of F1_TEAMS) {
      for (const color of [
        t.accent,
        ...Object.values(t.light),
        ...Object.values(t.dark),
      ]) {
        expect(color, `${t.slug}: ${color}`).toMatch(HEX_COLOR);
      }
    }
  });

  it('onAccent contrasta al menos 4,5:1 sobre el acento en los dos temas', () => {
    for (const t of F1_TEAMS) {
      for (const set of [t.light, t.dark]) {
        expect(contrastRatio(set.onAccent, set.accent), `${t.slug} ${set.accent}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('el acento llega a 3:1 contra la superficie y el fondo de cada tema', () => {
    for (const t of F1_TEAMS) {
      for (const bg of LIGHT_SURFACES) {
        expect(contrastRatio(t.light.accent, bg), `${t.slug} claro`).toBeGreaterThanOrEqual(MIN_ACCENT_CONTRAST);
      }
      for (const bg of DARK_SURFACES) {
        expect(contrastRatio(t.dark.accent, bg), `${t.slug} oscuro`).toBeGreaterThanOrEqual(MIN_ACCENT_CONTRAST);
      }
    }
  });

  it('ningún par de equipos queda casi idéntico en un mismo tema', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (let i = 0; i < F1_TEAMS.length; i++) {
        for (let j = i + 1; j < F1_TEAMS.length; j++) {
          const a = F1_TEAMS[i];
          const b = F1_TEAMS[j];
          expect(deltaE(a[theme].accent, b[theme].accent), `${a.slug} / ${b.slug} (${theme})`).toBeGreaterThanOrEqual(8);
        }
      }
    }
  });

  it('respeta el color de marca cuando ya contrasta', () => {
    expect(findTeam('ferrari')!.light.accent).toBe('#E8002D');
    expect(findTeam('ferrari')!.dark.accent).toBe('#E8002D');
    // Turquesa sobre blanco: 1,4:1. Se oscurece en claro y se conserva en oscuro.
    expect(findTeam('mercedes')!.light.accent).not.toBe('#27F4D2');
    expect(findTeam('mercedes')!.dark.accent).toBe('#27F4D2');
    // Casi negro sobre el fondo oscuro: se aclara.
    expect(findTeam('cadillac')!.dark.accent).not.toBe('#3A3A44');
  });
});

describe('funciones de color', () => {
  it('contrastRatio da 21 entre negro y blanco y 1 entre iguales', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#67B31F', '#67B31F')).toBeCloseTo(1, 5);
  });

  it('pickOnAccent elige el texto con más contraste', () => {
    expect(pickOnAccent('#E8002D')).toBe('#FFFFFF');
    expect(pickOnAccent('#27F4D2')).toBe('#15151E');
  });

  it('fitContrast no toca un color que ya cumple', () => {
    expect(fitContrast('#3671C6', LIGHT_SURFACES, 3, '#000000')).toBe('#3671C6');
  });
});

describe('acento por defecto', () => {
  it('coincide con los tokens de globals.css', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    const root = css.match(/:root \{[\s\S]*?--color-primary: (#[0-9a-fA-F]{6});/);
    const dark = css.match(/html\[data-theme="dark"\] \{[\s\S]*?--color-primary: (#[0-9a-fA-F]{6});/);
    expect(root?.[1].toUpperCase()).toBe(DEFAULT_ACCENT.light.accent);
    expect(dark?.[1].toUpperCase()).toBe(DEFAULT_ACCENT.dark.accent);
  });

  it('llega a 3:1 contra las superficies de cada tema', () => {
    for (const bg of LIGHT_SURFACES) expect(contrastRatio(DEFAULT_ACCENT.light.accent, bg)).toBeGreaterThanOrEqual(3);
    for (const bg of DARK_SURFACES) expect(contrastRatio(DEFAULT_ACCENT.dark.accent, bg)).toBeGreaterThanOrEqual(3);
  });
});

describe('teamAccentCss / isTeamSlug', () => {
  it('genera las reglas de los dos temas para cada equipo', () => {
    const css = teamAccentCss();
    for (const slug of F1_TEAM_SLUGS) {
      expect(css).toContain(`:root[data-team="${slug}"]{`);
      expect(css).toContain(`:root[data-theme="dark"][data-team="${slug}"]{`);
    }
  });

  it('isTeamSlug solo acepta los 11 slugs', () => {
    expect(isTeamSlug('haas')).toBe(true);
    expect(isTeamSlug('sauber')).toBe(false);
    expect(isTeamSlug(null)).toBe(false);
  });
});
