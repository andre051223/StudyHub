/**
 * Equipos de la temporada 2026 de Fórmula 1: fuente única de los colores de
 * acento y de la referencia a cada logo.
 *
 * El acento del usuario cambia con su equipo favorito. De cada equipo solo se
 * escribe a mano su color de marca (`accent`); las variantes por tema y el
 * color del texto que va encima se **calculan** aquí por contraste, para que
 * ningún acento se quede ilegible:
 *
 * - En cada tema el acento debe llegar a 3:1 contra `--color-surface` y
 *   `--color-bg` (contraste mínimo de un componente de interfaz). Si no llega,
 *   se oscurece (modo claro) o se aclara (modo oscuro) lo justo.
 * - `onAccent` es blanco o `#15151E`, el que más contraste dé sobre el acento
 *   de ese tema. Los tests exigen al menos 4,5:1.
 *
 * Los colores de partida son los de la paleta de equipos de las
 * transmisiones de F1. Audi y Cadillac no tienen una fuente oficial fiable
 * para 2026: Audi va en titanio y Cadillac casi en negro, por decisión del
 * proyecto (ver markdown/prompt-rediseno-f1-studyhub.md).
 *
 * Este archivo no importa los SVG de los logos: lo usan el script inicial
 * del tema y los tests, que no necesitan cargarlos. La referencia `logo` la
 * resuelve components/f1/TeamLogo.tsx.
 */

export const F1_TEAM_SLUGS = [
  'mclaren',
  'ferrari',
  'red-bull',
  'mercedes',
  'aston-martin',
  'alpine',
  'williams',
  'racing-bulls',
  'haas',
  'audi',
  'cadillac',
] as const;

export type F1TeamSlug = (typeof F1_TEAM_SLUGS)[number];

/** Ícono de la librería simple-icons (SVG de un solo color). */
export interface SimpleIconLogo {
  source: 'simple-icons';
  /** Nombre de la exportación de simple-icons, p. ej. `siFerrari`. */
  icon: string;
}

/** Archivo guardado en `public/teams/` (SVG o PNG con fondo transparente; ver public/teams/FUENTES.md). */
export interface FileLogo {
  source: 'file';
  src: string;
  /**
   * El logo tiene partes oscuras o varios colores que no se leen sobre el fondo
   * oscuro: en su versión a color se pinta sobre una placa clara.
   */
  needsLightPlate: boolean;
}

export type TeamLogoRef = SimpleIconLogo | FileLogo;

/** Colores de un tema ya resueltos. */
export interface AccentSet {
  /** Acento del tema (≥ 3:1 contra superficie y fondo). */
  accent: string;
  /** Variante para hover y estados presionados. */
  accentDark: string;
  /** Variante suave para detalles. */
  accentLight: string;
  /** Texto o icono sobre el acento (blanco o #15151E, ≥ 4,5:1). */
  onAccent: string;
}

export interface F1Team {
  slug: F1TeamSlug;
  name: string;
  /** Color de marca tal como lo usa el equipo. */
  accent: string;
  light: AccentSet;
  dark: AccentSet;
  logo: TeamLogoRef;
}

// ─────────────────────────────────────────────────────────────
// Superficies de cada tema (deben coincidir con app/globals.css)
// ─────────────────────────────────────────────────────────────

export const LIGHT_SURFACES = ['#FFFFFF', '#F4F4F6'] as const;
export const DARK_SURFACES = ['#1F1F27', '#15151E'] as const;
export const ON_ACCENT_LIGHT = '#FFFFFF';
export const ON_ACCENT_DARK = '#15151E';
/** Contraste mínimo de un componente de interfaz contra su fondo (WCAG 1.4.11). */
export const MIN_ACCENT_CONTRAST = 3;

// ─────────────────────────────────────────────────────────────
// Color: funciones puras
// ─────────────────────────────────────────────────────────────

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function toRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex(rgb: number[]): string {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

function linear(channel: number): number {
  const v = channel / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** Luminancia relativa (WCAG 2.x). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Relación de contraste WCAG entre dos colores, de 1 a 21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Mezcla `a` hacia `b` en proporción `t` (0 = a, 1 = b). */
export function mixHex(a: string, b: string, t: number): string {
  const ra = toRgb(a);
  const rb = toRgb(b);
  return toHex(ra.map((v, i) => v + (rb[i] - v) * t));
}

/**
 * El color más parecido a `color` que llega a `min` contra todos los fondos,
 * mezclándolo poco a poco hacia `toward` (negro en claro, blanco en oscuro).
 * Si ya cumple, se devuelve tal cual.
 */
export function fitContrast(
  color: string,
  backgrounds: readonly string[],
  min: number,
  toward: string
): string {
  for (let step = 0; step <= 100; step++) {
    const candidate = mixHex(color, toward, step / 100);
    if (backgrounds.every((bg) => contrastRatio(candidate, bg) >= min)) return candidate;
  }
  return toward.toUpperCase();
}

/** Blanco o #15151E: el que más contraste da sobre `accent`. */
export function pickOnAccent(accent: string): string {
  return contrastRatio(ON_ACCENT_LIGHT, accent) >= contrastRatio(ON_ACCENT_DARK, accent)
    ? ON_ACCENT_LIGHT
    : ON_ACCENT_DARK;
}

function accentSet(accent: string, onAccent = pickOnAccent(accent)): AccentSet {
  return {
    accent,
    accentDark: mixHex(accent, '#000000', 0.15),
    accentLight: mixHex(accent, '#FFFFFF', 0.2),
    onAccent,
  };
}

/** Variantes de un color de marca para los dos temas. */
export function resolveAccents(accent: string, darkBase = accent): { light: AccentSet; dark: AccentSet } {
  return {
    light: accentSet(fitContrast(accent, LIGHT_SURFACES, MIN_ACCENT_CONTRAST, '#000000')),
    dark: accentSet(fitContrast(darkBase, DARK_SURFACES, MIN_ACCENT_CONTRAST, '#FFFFFF')),
  };
}

// ─────────────────────────────────────────────────────────────
// Equipos
// ─────────────────────────────────────────────────────────────

interface TeamSeed {
  slug: F1TeamSlug;
  name: string;
  accent: string;
  /**
   * Base distinta para el modo oscuro. Solo Audi la usa: su titanio y el
   * casi negro de Cadillac, aclarados para el fondo oscuro, quedaban
   * prácticamente iguales.
   */
  darkAccent?: string;
  logo: TeamLogoRef;
}

const SEEDS: TeamSeed[] = [
  { slug: 'mclaren', name: 'McLaren', accent: '#FF8000', logo: { source: 'simple-icons', icon: 'siMclaren' } },
  { slug: 'ferrari', name: 'Ferrari', accent: '#E8002D', logo: { source: 'simple-icons', icon: 'siFerrari' } },
  {
    slug: 'red-bull',
    name: 'Red Bull Racing',
    accent: '#3671C6',
    // Logo a color (sol amarillo y toros rojos): se lee sobre claro y oscuro.
    logo: { source: 'file', src: '/teams/red-bull.svg', needsLightPlate: false },
  },
  {
    slug: 'mercedes',
    name: 'Mercedes',
    accent: '#27F4D2',
    logo: { source: 'file', src: '/teams/mercedes.svg', needsLightPlate: false },
  },
  { slug: 'aston-martin', name: 'Aston Martin', accent: '#229971', logo: { source: 'simple-icons', icon: 'siAstonmartin' } },
  {
    slug: 'alpine',
    name: 'Alpine',
    accent: '#0093CC',
    logo: { source: 'file', src: '/teams/alpine.svg', needsLightPlate: true },
  },
  {
    slug: 'williams',
    name: 'Williams',
    accent: '#64C4FF',
    logo: { source: 'file', src: '/teams/williams.svg', needsLightPlate: false },
  },
  {
    slug: 'racing-bulls',
    name: 'Racing Bulls',
    accent: '#6692FF',
    // PNG con fondo transparente; el gris y el azul de Visa no se leen sobre
    // el fondo oscuro, así que va sobre la placa clara.
    logo: { source: 'file', src: '/teams/racing-bulls.png', needsLightPlate: true },
  },
  {
    slug: 'haas',
    name: 'Haas',
    accent: '#B6BABD',
    logo: { source: 'file', src: '/teams/haas.svg', needsLightPlate: true },
  },
  {
    slug: 'audi',
    name: 'Audi',
    accent: '#636B75',
    darkAccent: '#8A9199',
    logo: { source: 'simple-icons', icon: 'siAudi' },
  },
  { slug: 'cadillac', name: 'Cadillac', accent: '#3A3A44', logo: { source: 'simple-icons', icon: 'siCadillac' } },
];

export const F1_TEAMS: readonly F1Team[] = SEEDS.map((seed) => ({
  slug: seed.slug,
  name: seed.name,
  accent: seed.accent,
  logo: seed.logo,
  ...resolveAccents(seed.accent, seed.darkAccent),
}));

/**
 * Acento por defecto (sin equipo): el verde de marca. En modo claro, la
 * variante que llega a 3:1; el blanco encima se mantiene como excepción de
 * marca aunque no llegue a 4,5:1 (decisión del proyecto). Debe coincidir con
 * `:root` y `html[data-theme="dark"]` de app/globals.css.
 */
export const DEFAULT_ACCENT = {
  light: accentSet('#5B9E1B', ON_ACCENT_LIGHT),
  dark: accentSet('#67B31F', ON_ACCENT_LIGHT),
} as const;

export function isTeamSlug(value: unknown): value is F1TeamSlug {
  return typeof value === 'string' && (F1_TEAM_SLUGS as readonly string[]).includes(value);
}

export function findTeam(slug: string | null | undefined): F1Team | null {
  return F1_TEAMS.find((t) => t.slug === slug) ?? null;
}

/** Clave de localStorage con el equipo, para aplicar su acento antes del primer render. */
export const TEAM_STORAGE_KEY = 'studyhub_team';

function cssVars(set: AccentSet): string {
  return [
    `--color-primary:${set.accent}`,
    `--color-primary-dark:${set.accentDark}`,
    `--color-primary-light:${set.accentLight}`,
    `--color-on-primary:${set.onAccent}`,
  ].join(';');
}

/**
 * Hoja de estilos con el acento de cada equipo según `data-team` de <html>.
 *
 * Se aplica con un atributo y no escribiendo variables sueltas en <html>:
 * así cambiar de tema elige solo la variante correcta, sin JavaScript. Los
 * selectores usan `:root` para ganar en especificidad a
 * `html[data-theme="dark"]` de globals.css, cargue antes o después.
 *
 * `.team-ink-<slug>` pinta un elemento en el color de un equipo concreto
 * (los logos de las tarjetas del perfil), con su variante de cada tema.
 */
export function teamAccentCss(): string {
  return F1_TEAMS.map((t) =>
    [
      `:root[data-team="${t.slug}"]{${cssVars(t.light)}}`,
      `:root[data-theme="dark"][data-team="${t.slug}"]{${cssVars(t.dark)}}`,
      `.team-ink-${t.slug}{color:${t.light.accent}}`,
      `:root[data-theme="dark"] .team-ink-${t.slug}{color:${t.dark.accent}}`,
    ].join('')
  ).join('');
}
