'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Flag,
  LogOut,
  Menu,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sprout,
  SquareCheckBig,
  Timer,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { clearOfflineNotes } from '@/lib/offline';
import { useSidebarState } from '@/hooks/useHtmlPreference';
import { cn, initialsOf } from '@/lib/utils';
import type { F1TeamSlug } from '@/lib/f1/teams';
import { RacingAvatar } from '@/components/f1/RacingAvatar';
import { clearTeam } from '@/components/f1/teamTheme';
import { ThemeToggle } from './ThemeToggle';

/**
 * Navegación principal: barra lateral fija a la izquierda.
 *
 * Desde `md` tiene dos estados, normal (248 px, icono y nombre) y contraída
 * (72 px, solo iconos con tooltip). El estado vive en `data-sidebar` de
 * <html> (lo fija `themeInitScript` antes del primer render) y el CSS de
 * globals.css decide el ancho, qué textos se ven y el desplazamiento del
 * contenido (`--sidebar-width`). React no renderiza nada distinto según el
 * estado, así que el HTML del servidor coincide con el del cliente y no hay
 * parpadeo al recargar.
 *
 * Bajo `md` la barra se vuelve una barra superior compacta (`--app-topbar-h`)
 * con un botón que abre la navegación como panel deslizable.
 */

export const NAV_LINKS = [
  { href: '/desarrollo-personal', label: 'Desarrollo personal', icon: Sprout },
  { href: '/notes', label: 'Notas', icon: NotebookPen },
  { href: '/tasks', label: 'Tareas', icon: SquareCheckBig },
  { href: '/agenda', label: 'Agenda', icon: CalendarDays },
  { href: '/timer', label: 'Tiempo de estudio', icon: Timer },
];

/** Accesos del menú de usuario y del pie del panel móvil. */
const USER_LINKS = [
  { href: '/profile', label: 'Perfil', icon: User },
  { href: '/configuracion', label: 'Configuración', icon: Settings },
];

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SidebarProps {
  userEmail?: string;
  userName?: string;
  racingNumber: number | null;
  team: F1TeamSlug | null;
}

export function Sidebar({ userEmail, userName, racingNumber, team }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [sidebar, setSidebar] = useSidebarState();
  const collapsed = sidebar === 'collapsed';

  // El panel móvil recuerda en qué ruta se abrió: al navegar, la ruta cambia y
  // el panel queda cerrado sin necesidad de un efecto que lo cierre.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawerOpen = drawerPath === pathname;
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  async function handleLogout() {
    await supabase.auth.signOut();
    // Los apuntes guardados para leer sin conexión no se quedan en el equipo
    // después de cerrar sesión (ver lib/offline.ts).
    clearOfflineNotes();
    // La pantalla de inicio de sesión vuelve al verde por defecto.
    clearTeam();
    toast.success('Sesión cerrada');
    router.push('/login');
    router.refresh();
  }

  function closeDrawer() {
    setDrawerPath(null);
    menuButtonRef.current?.focus();
  }

  const displayName = userName || userEmail || 'Usuario';
  const avatar = <RacingAvatar racingNumber={racingNumber} team={team} initials={initialsOf(userName, userEmail)} />;

  return (
    <>
      {/* ── Barra superior compacta (bajo md) ─────────────────────── */}
      <header className="md:hidden fixed top-0 inset-x-0 z-40 h-[var(--app-topbar-h)] flex items-center gap-2 px-3 bg-[var(--color-surface)] border-b border-[var(--color-gray-border)]">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setDrawerPath(pathname)}
          aria-label="Abrir menú de navegación"
          aria-expanded={drawerOpen}
          aria-controls="app-drawer"
          className="flex items-center justify-center w-10 h-10 rounded-lg text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] hover:text-[var(--color-text)] transition-colors"
        >
          <Menu size={20} strokeWidth={2.25} />
        </button>
        <Logo />
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </header>

      {/* ── Barra lateral (desde md) ──────────────────────────────── */}
      <aside
        id="app-sidebar"
        aria-label="Navegación principal"
        className="app-sidebar hidden md:flex fixed inset-y-0 left-0 z-40 w-[var(--sidebar-width)] flex-col bg-[var(--color-surface)] border-r border-[var(--color-gray-border)] transition-[width] duration-200 ease-out"
      >
        <div className="flex items-center h-16 px-[18px] shrink-0">
          <Logo />
        </div>

        <NavList pathname={pathname} />

        <div className="mt-auto flex flex-col gap-1 px-3 py-3 border-t border-[var(--color-gray-border)]">
          <ThemeToggle variant="row" />
          <button
            type="button"
            onClick={() => setSidebar(collapsed ? 'expanded' : 'collapsed')}
            aria-expanded={!collapsed}
            aria-controls="app-sidebar"
            aria-label={collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'}
            title={collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'}
            className="sidebar-item"
          >
            {/* Los dos iconos y textos se alternan por CSS con data-sidebar:
                así el primer render ya muestra el correcto. */}
            <PanelLeftClose size={18} strokeWidth={2.25} aria-hidden className="shrink-0 sidebar-expanded-only" />
            <PanelLeftOpen size={18} strokeWidth={2.25} aria-hidden className="shrink-0 sidebar-collapsed-only" />
            <span className="sidebar-label">Contraer barra</span>
            <span className="sidebar-tip" aria-hidden>Expandir barra</span>
          </button>
          <UserMenu
            avatar={avatar}
            displayName={displayName}
            userEmail={userEmail}
            onLogout={handleLogout}
          />
        </div>
      </aside>

      {/* ── Panel deslizable (bajo md) ────────────────────────────── */}
      {drawerOpen && (
        <MobileDrawer
          pathname={pathname}
          avatar={avatar}
          displayName={displayName}
          userEmail={userEmail}
          onClose={closeDrawer}
          onNavigate={() => setDrawerPath(null)}
          onLogout={handleLogout}
        />
      )}
    </>
  );
}

function Logo() {
  return (
    <Link href="/dashboard" aria-label="StudyHub, ir al inicio" className="flex items-center gap-2.5 min-w-0 rounded-md">
      <span className="w-9 h-9 rounded-md bg-[var(--color-primary)] flex items-center justify-center shrink-0">
        <Flag size={18} strokeWidth={2.25} className="text-[var(--color-on-primary)]" aria-hidden />
      </span>
      <span className="sidebar-label font-display font-black text-xl uppercase tracking-wide text-[var(--color-text)] -skew-x-6">
        StudyHub
      </span>
    </Link>
  );
}

function NavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1 px-3 py-2">
      {NAV_LINKS.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-label={label}
            title={label}
            aria-current={active ? 'page' : undefined}
            className={cn('sidebar-item', active && 'is-active accent-tab-active')}
          >
            <Icon size={18} strokeWidth={2.25} aria-hidden className="shrink-0 sidebar-icon" />
            <span className="sidebar-label">{label}</span>
            <span className="sidebar-tip" aria-hidden>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

interface UserProps {
  avatar: React.ReactNode;
  displayName: string;
  userEmail?: string;
  onLogout: () => void;
}

function UserMenu({ avatar, displayName, userEmail, onLogout }: UserProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Al abrir, el foco pasa a la primera opción para poder seguir con el teclado.
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Menú de usuario: ${displayName}`}
        title={displayName}
        className="sidebar-item h-auto min-h-11 py-1.5"
      >
        {avatar}
        <span className="sidebar-label min-w-0 flex-1 text-left leading-tight">
          <span className="block truncate text-sm text-[var(--color-text)]">{displayName}</span>
          {userEmail && displayName !== userEmail && (
            <span className="block truncate text-xs font-normal text-[var(--color-gray-mid)]">{userEmail}</span>
          )}
        </span>
        <span className="sidebar-tip" aria-hidden>{displayName}</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
          <div
            ref={menuRef}
            role="menu"
            aria-label="Opciones de usuario"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                close();
              }
            }}
            className="absolute left-0 bottom-full mb-2 w-60 z-50 py-1 bg-[var(--color-surface)] rounded-xl shadow-[var(--shadow-card)] border border-[var(--color-gray-border)]"
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--color-gray-border)]">
              {avatar}
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--color-text)] truncate">{displayName}</p>
                {userEmail && <p className="text-xs text-[var(--color-gray-mid)] truncate">{userEmail}</p>}
              </div>
            </div>
            {USER_LINKS.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] focus-visible:bg-[var(--color-gray-light)] focus-visible:outline-none transition-colors"
              >
                <Icon size={15} strokeWidth={2.25} aria-hidden />
                {label}
              </Link>
            ))}
            <button
              type="button"
              role="menuitem"
              onClick={onLogout}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 focus-visible:bg-red-50 dark:focus-visible:bg-red-500/15 focus-visible:outline-none transition-colors"
            >
              <LogOut size={15} strokeWidth={2.25} aria-hidden />
              Cerrar sesión
            </button>
          </div>
        </>
      )}
    </div>
  );
}

interface DrawerProps extends UserProps {
  pathname: string;
  onClose: () => void;
  onNavigate: () => void;
}

function MobileDrawer({ pathname, avatar, displayName, userEmail, onClose, onNavigate, onLogout }: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Al abrir, el foco entra en el panel.
  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, []);

  // Esc cierra y Tab no sale del panel mientras está abierto.
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="md:hidden fixed inset-0 z-50">
      <div className="drawer-backdrop absolute inset-0 bg-black/50" onClick={onClose} aria-hidden />
      <div
        id="app-drawer"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menú de navegación"
        onKeyDown={onKeyDown}
        className="drawer-panel absolute inset-y-0 left-0 w-[min(288px,85vw)] flex flex-col bg-[var(--color-surface)] shadow-[var(--shadow-card)]"
      >
        <div className="flex items-center justify-between h-16 px-[18px] shrink-0">
          <Logo />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú de navegación"
            className="flex items-center justify-center w-10 h-10 rounded-lg text-[var(--color-text-soft)] hover:bg-[var(--color-gray-light)] transition-colors"
          >
            <X size={20} strokeWidth={2.25} />
          </button>
        </div>

        <NavList pathname={pathname} onNavigate={onNavigate} />

        <div className="mt-auto flex flex-col gap-1 px-3 py-3 border-t border-[var(--color-gray-border)]">
          <div className="flex items-center gap-3 px-3.5 py-2">
            {avatar}
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-medium text-[var(--color-text)]">{displayName}</p>
              {userEmail && displayName !== userEmail && (
                <p className="truncate text-xs text-[var(--color-gray-mid)]">{userEmail}</p>
              )}
            </div>
          </div>
          {USER_LINKS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={pathname.startsWith(href) ? 'page' : undefined}
              className={cn('sidebar-item', pathname.startsWith(href) && 'is-active accent-tab-active')}
            >
              <Icon size={18} strokeWidth={2.25} aria-hidden className="shrink-0 sidebar-icon" />
              <span className="sidebar-label">{label}</span>
            </Link>
          ))}
          <button
            type="button"
            onClick={onLogout}
            className="sidebar-item text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15"
          >
            <LogOut size={18} strokeWidth={2.25} aria-hidden className="shrink-0" />
            <span className="sidebar-label">Cerrar sesión</span>
          </button>
        </div>
      </div>
    </div>
  );
}
