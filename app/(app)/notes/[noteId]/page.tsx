import type { Viewport } from 'next';
import { createClient, getCurrentUser } from '@/lib/supabase/server';
import { notFound } from 'next/navigation';
import { NoteEditor, type MoveTarget } from '@/components/notes/NoteEditor';
import { uuid } from '@/lib/api/schemas';

interface Props {
  params: Promise<{ noteId: string }>;
}

/**
 * Con el teclado en pantalla abierto, la ventana se encoge en vez de quedar
 * tapada: así la cinta fijada abajo sigue visible sobre el teclado (Chrome
 * para Android, por defecto, solo redimensiona la vista visual).
 */
export const viewport: Viewport = {
  interactiveWidget: 'resizes-content',
};

/**
 * Editor de una página. Además de la página trae su sección y su cuaderno
 * (migas de pan), las páginas de la misma sección (panel lateral) y todas las
 * secciones del usuario (para «Mover a…»).
 */
export default async function NoteEditorPage({ params }: Props) {
  const { noteId } = await params;
  if (!uuid.safeParse(noteId).success) notFound();

  const supabase = await createClient();
  const user = await getCurrentUser();
  const userId = user!.id;

  const { data: note } = await supabase
    .from('notes')
    .select('*')
    .eq('id', noteId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!note) notFound();

  const [{ data: section }, { data: siblings }, { data: allSections }, { data: notebooks }, { data: canvas }] =
    await Promise.all([
    supabase
      .from('notebook_sections')
      .select('id, name, color, notebook_id')
      .eq('id', note.section_id)
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('notes')
      .select('id, title, updated_at')
      .eq('user_id', userId)
      .eq('section_id', note.section_id)
      .order('position')
      .order('created_at'),
    supabase
      .from('notebook_sections')
      .select('id, name, notebook_id, position')
      .eq('user_id', userId)
      .order('position'),
    supabase
      .from('notebooks')
      .select('id, name, color, default_paper, position')
      .eq('user_id', userId)
      .order('position'),
    // Tinta y objetos: tabla aparte para que listados y búsqueda no los carguen.
    supabase.from('note_canvas').select('*').eq('note_id', note.id).eq('user_id', userId).maybeSingle(),
  ]);

  const notebook = notebooks?.find((nb) => nb.id === section?.notebook_id);
  if (!section || !notebook) notFound();

  const notebookName = new Map((notebooks ?? []).map((nb) => [nb.id, nb.name]));
  const notebookOrder = new Map((notebooks ?? []).map((nb, i) => [nb.id, i]));
  const moveTargets: MoveTarget[] = (allSections ?? [])
    .slice()
    .sort(
      (a, b) =>
        (notebookOrder.get(a.notebook_id) ?? 0) - (notebookOrder.get(b.notebook_id) ?? 0) ||
        a.position - b.position
    )
    .map((s) => ({ id: s.id, name: s.name, notebookId: s.notebook_id, notebookName: notebookName.get(s.notebook_id) ?? 'Cuaderno' }));

  return (
    <NoteEditor
      key={note.id}
      note={note}
      notebook={notebook}
      section={section}
      siblings={siblings ?? []}
      moveTargets={moveTargets}
      userId={userId}
      initialCanvas={canvas ?? null}
    />
  );
}
