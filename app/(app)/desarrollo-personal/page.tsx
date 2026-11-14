import { createClient, getCurrentUser } from '@/lib/supabase/server';
import { HabitModel } from '@/lib/models';
import { HabitsClient } from '@/components/habits/HabitsClient';

/**
 * Carga inicial del tracker de hábitos.
 *
 * Los registros se traen desde el 1 de enero del año anterior (para comparar
 * «este año» con «el año pasado») o desde el inicio del hábito más antiguo si
 * es anterior, hasta el final del año siguiente. Los años salen del reloj del
 * servidor (UTC), de ahí el margen de un año a cada lado: cerca del 1 de
 * enero, el año del servidor y el de Colombia pueden no coincidir.
 */
export default async function DesarrolloPersonalPage() {
  const supabase = await createClient();
  const user = await getCurrentUser();
  const model = new HabitModel(supabase);

  const habits = await model.findAllByUser(user!.id);

  const year = new Date().getUTCFullYear();
  let from = `${year - 1}-01-01`;
  for (const h of habits) if (h.start_date < from) from = h.start_date;
  const logs = habits.length > 0 ? await model.findLogs(user!.id, from, `${year + 1}-12-31`) : [];

  return (
    <main className="max-w-6xl mx-auto px-4 md:px-6 py-8">
      <header className="mb-6">
        <h1 className="heading-page text-[var(--color-text)]">Desarrollo personal</h1>
        <p className="text-[var(--color-text-soft)] text-sm mt-1">
          Construye hábitos día a día y mira cómo evoluciona tu constancia.
        </p>
      </header>
      <HabitsClient initialHabits={habits} initialLogs={logs} userId={user!.id} />
    </main>
  );
}
