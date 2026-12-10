import { createClient, getCurrentUser } from '@/lib/supabase/server';
import { CategoryModel } from '@/lib/models';
import { SettingsClient } from '@/components/settings/SettingsClient';

/**
 * Configuración: apariencia, categorías, metas de estudio, Pomodoro y sonido.
 *
 * Reúne lo que antes estaba repartido entre /categories (que ahora redirige
 * aquí, a #categorias) y la pestaña «Metas» de /timer, que sigue mostrando el
 * progreso y puede editar las metas con el mismo formulario.
 */
export default async function ConfiguracionPage() {
  const supabase = await createClient();
  const user = await getCurrentUser();

  const [categories, { data: profile }] = await Promise.all([
    new CategoryModel(supabase).findAllByUser(user!.id),
    supabase
      .from('profiles')
      .select('daily_goal_minutes, weekly_goal_minutes')
      .eq('id', user!.id)
      .single(),
  ]);

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="heading-page text-[var(--color-text)] mb-2">Configuración</h1>
      <p className="text-[var(--color-text-soft)] text-sm mb-6">
        Ajusta la apariencia, tus categorías, tus metas de estudio, el Pomodoro y los avisos de Tiempo de estudio.
      </p>
      <SettingsClient
        categories={categories}
        dailyGoal={profile?.daily_goal_minutes ?? 60}
        weeklyGoal={profile?.weekly_goal_minutes ?? 300}
      />
    </main>
  );
}
