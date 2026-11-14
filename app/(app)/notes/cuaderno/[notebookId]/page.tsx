import { notFound } from 'next/navigation';
import { createClient, getCurrentUser } from '@/lib/supabase/server';
import { NotebookModel, NotebookSectionModel } from '@/lib/models';
import { uuid } from '@/lib/api/schemas';
import { NotebookClient, type NotebookPage } from '@/components/notes/NotebookClient';

interface Props {
  params: Promise<{ notebookId: string }>;
  searchParams: Promise<{ seccion?: string }>;
}

export default async function NotebookPage({ params, searchParams }: Props) {
  const [{ notebookId }, { seccion }] = await Promise.all([params, searchParams]);
  if (!uuid.safeParse(notebookId).success) notFound();

  const supabase = await createClient();
  const user = await getCurrentUser();
  const userId = user!.id;

  const [notebook, sections] = await Promise.all([
    new NotebookModel(supabase).findById(notebookId, userId),
    new NotebookSectionModel(supabase).findByNotebook(notebookId, userId),
  ]);
  if (!notebook) notFound();

  const sectionIds = sections.map((s) => s.id);
  const { data: pages } = sectionIds.length
    ? await supabase
        .from('notes')
        .select('id, title, content_text, section_id, position, paper_type, paper_spacing, updated_at, created_at')
        .eq('user_id', userId)
        .in('section_id', sectionIds)
    : { data: [] };

  return (
    <NotebookClient
      key={notebook.id}
      notebook={notebook}
      initialSections={sections}
      initialPages={(pages ?? []) as NotebookPage[]}
      initialSectionId={seccion ?? null}
      userId={userId}
    />
  );
}
