import type { Metadata } from 'next';
import { Caveat, Roboto } from 'next/font/google';
import { Toaster } from 'sonner';
import { ServiceWorkerRegistrar } from '@/components/shared/ServiceWorkerRegistrar';
import './globals.css';

const roboto = Roboto({
  variable: '--font-roboto',
  subsets: ['latin'],
  weight: ['300', '400', '500', '700'],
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

// Se ejecuta antes del primer render para evitar el "flash" de tema incorrecto (FOUC).
const themeInitScript = `
(function () {
  try {
    var stored = localStorage.getItem('studyhub_theme');
    var theme = stored || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`${roboto.variable} ${caveat.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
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
