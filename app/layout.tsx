import type { Metadata } from 'next';
import { Caveat, Roboto, Titillium_Web } from 'next/font/google';
import { Toaster } from 'sonner';
import { ServiceWorkerRegistrar } from '@/components/shared/ServiceWorkerRegistrar';
import { F1_TEAM_SLUGS, TEAM_STORAGE_KEY, teamAccentCss } from '@/lib/f1/teams';
import './globals.css';

const roboto = Roboto({
  variable: '--font-roboto',
  subsets: ['latin'],
  weight: ['300', '400', '500', '700'],
});

// Tipografía técnica de los rótulos (títulos, etiquetas, cifras grandes y el
// número del avatar), inspirada en la de las transmisiones de F1. El cuerpo
// sigue en Roboto. Sin cursivas reales: el peso 900 no las tiene, así que la
// inclinación de los rótulos se hace con `skew` (ver globals.css).
const titillium = Titillium_Web({
  variable: '--font-titillium',
  subsets: ['latin'],
  weight: ['400', '600', '700', '900'],
});

// Letra manuscrita del editor de páginas. Sin precarga: el navegador solo la
// descarga cuando una página la usa.
const caveat = Caveat({
  variable: '--font-caveat',
  subsets: ['latin'],
  preload: false,
});

export const metadata: Metadata = {
  title: 'StudyHub | Tu espacio de estudio',
  description:
    'Centraliza tus apuntes, tareas y sesiones de estudio en un solo lugar.',
};

// Se ejecuta antes del primer render para evitar el "flash" de tema incorrecto
// (FOUC), de barra lateral con el ancho equivocado y de acento verde antes del
// color del equipo. Las mismas claves y valores que usan
// hooks/useHtmlPreference.ts y components/f1/TeamThemeSync.tsx; la lista de
// equipos se genera desde lib/f1/teams.ts, no se copia a mano.
const themeInitScript = `
(function () {
  var root = document.documentElement;
  try {
    var stored = localStorage.getItem('studyhub_theme');
    var theme = stored === 'dark' || stored === 'light'
      ? stored
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    root.dataset.theme = theme;
  } catch (e) {}
  try {
    root.dataset.sidebar = localStorage.getItem('studyhub_sidebar') === 'collapsed' ? 'collapsed' : 'expanded';
  } catch (e) {
    root.dataset.sidebar = 'expanded';
  }
  try {
    var team = localStorage.getItem('${TEAM_STORAGE_KEY}');
    if (${JSON.stringify(F1_TEAM_SLUGS)}.indexOf(team) !== -1) root.dataset.team = team;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`${roboto.variable} ${titillium.variable} ${caveat.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* Acento de cada equipo según data-team (ver lib/f1/teams.ts). */}
        <style dangerouslySetInnerHTML={{ __html: teamAccentCss() }} />
      </head>
      <body className="h-full antialiased">
        {children}
        {/* visibleToasts: red de seguridad para que nunca se apilen avisos. */}
        <Toaster position="top-right" richColors closeButton visibleToasts={3} />
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
