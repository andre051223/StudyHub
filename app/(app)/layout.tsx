import { redirect } from 'next/navigation';
import { createClient, getCurrentUser } from '@/lib/supabase/server';
import { Sidebar } from '@/components/shared/Sidebar';
import { TeamThemeSync } from '@/components/f1/TeamThemeSync';
import { isTeamSlug } from '@/lib/f1/teams';
import { ConfirmProvider } from '@/components/shared/ConfirmProvider';
import { CommandPalette } from '@/components/shared/CommandPalette';
import { InstallPrompt } from '@/components/shared/InstallPrompt';
import { TimerProvider } from '@/components/timer/TimerProvider';
import { TimerIndicator } from '@/components/timer/TimerIndicator';

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  if (!user) {
    redirect('/login');
  }

  const supabase = await createClient();

  const { data: profile } = await supabase
    .from('profiles')
    // Las columnas pomodoro_* siguen en la tabla pero ya no se leen: el modo
    // Pomodoro se retiró del reloj (solo queda en el historial).
    .select('full_name, racing_number, favorite_team')
    .eq('id', user.id)
    .single();

  const favoriteTeam = isTeamSlug(profile?.favorite_team) ? profile.favorite_team : null;

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      {/* Acento del equipo favorito en toda el área autenticada. */}
      <TeamThemeSync team={favoriteTeam} />
      <Sidebar
        userEmail={user.email}
        userName={profile?.full_name ?? undefined}
        racingNumber={profile?.racing_number ?? null}
        team={favoriteTeam}
      />
      {/* El contenido se aparta de la barra lateral (--sidebar-width, 0 bajo
          md) y de la barra superior móvil (--app-topbar-h, 0 desde md). Ver
          globals.css. `min-w-0`: la hoja de las páginas tiene ancho fijo. */}
      <div className="min-w-0 pt-[var(--app-topbar-h)] pl-[var(--sidebar-width)] transition-[padding] duration-200 ease-out">
        {/* El temporizador vive aquí y no en /timer para que siga corriendo
            —y guarde la sesión al terminar— mientras se navega por la app.
            Ver components/timer/TimerProvider.tsx. */}
        <TimerProvider>
          {/* Un solo diálogo de confirmación para toda el área autenticada.
              Ver components/shared/ConfirmProvider.tsx. */}
          <ConfirmProvider>
            {children}
            {/* Ctrl+K desde cualquier pantalla del área autenticada. */}
            <CommandPalette />
            <InstallPrompt />
            {/* Reloj activo visible fuera de /timer. */}
            <TimerIndicator />
          </ConfirmProvider>
        </TimerProvider>
      </div>
    </div>
  );
}
