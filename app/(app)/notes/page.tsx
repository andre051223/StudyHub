import { createClient, getCurrentUser } from '@/lib/supabase/server';
import { NotebookModel, withStats } from '@/lib/models';
import { NotesClient } from '@/components/notes/NotesClient';
import { OfflineNotesCache } from '@/components/notes/OfflineNotesCache';

export default async function NotesPage() {
  const supabase = await createClient();
  const user = await getCurrentUser();
  const userId = user!.id;
  const notebookModel = new NotebookModel(supabase);

  // Usuario nuevo sin cuadernos: «Notas rápidas › General».
  await notebookModel.ensureDefaultNotebook(userId);

  const [notebooks, { data: sections }, { data: pages }] = await Promise.all([
    notebookModel.findAllByUser(userId),
    supabase
      .from('notebook_sections')
      .select('id, notebook_id, name, color')
      .eq('user_id', userId)
      .order('position'),
    supabase
      .from('notes')
      .select('id, title, content_text, tags, section_id, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false }),
  ]);

  return (
    <>
      {/* Copia local para poder leer los apuntes sin conexión (C10). */}
      <OfflineNotesCache userId={userId} notes={pages ?? []} />
      <NotesClient
        initialNotebooks={withStats(notebooks, sections ?? [], pages ?? [])}
        sections={sections ?? []}
        pages={pages ?? []}
      />
    </>
  );
}
