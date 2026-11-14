import { NextRequest } from 'next/server';
import { NotebookModel, NotebookSectionModel } from '@/lib/models';
import { updateNotebookSchema, uuid } from '@/lib/api/schemas';
import { getAuthContext, parseBody, isResponse, ok, err, errorResponse } from '@/lib/api/helpers';

/** Valida el segmento de ruta antes de tocar la base. */
async function resolveId(params: Promise<{ id: string }>) {
  const { id } = await params;
  return uuid.safeParse(id).success ? id : null;
}

/** El cuaderno con sus secciones. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const id = await resolveId(params);
  if (!id) return err('Identificador inválido.', 400);

  try {
    const notebook = await new NotebookModel(ctx.supabase).findById(id, ctx.userId);
    if (!notebook) return err('Cuaderno no encontrado', 404);
    const sections = await new NotebookSectionModel(ctx.supabase).findByNotebook(id, ctx.userId);
    return ok({ ...notebook, sections });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const id = await resolveId(params);
  if (!id) return err('Identificador inválido.', 400);

  const body = await parseBody(req, updateNotebookSchema);
  if (isResponse(body)) return body;

  try {
    return ok(await new NotebookModel(ctx.supabase).update(id, body.data, ctx.userId));
  } catch (e) {
    return errorResponse(e);
  }
}

/** Borra el cuaderno con todas sus secciones y páginas. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const id = await resolveId(params);
  if (!id) return err('Identificador inválido.', 400);

  try {
    await new NotebookModel(ctx.supabase).delete(id, ctx.userId);
    return ok({ deleted: true });
  } catch (e) {
    return errorResponse(e);
  }
}
