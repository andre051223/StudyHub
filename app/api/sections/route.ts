import { NextRequest } from 'next/server';
import { NotebookSectionModel } from '@/lib/models';
import { createSectionSchema, uuid } from '@/lib/api/schemas';
import { getAuthContext, parseBody, isResponse, ok, err, errorResponse } from '@/lib/api/helpers';

/** Secciones del usuario; con `?notebook_id=` solo las de ese cuaderno. */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const notebookId = req.nextUrl.searchParams.get('notebook_id');
  if (notebookId && !uuid.safeParse(notebookId).success) return err('Identificador inválido.', 400);

  try {
    const model = new NotebookSectionModel(ctx.supabase);
    return ok(
      notebookId
        ? await model.findByNotebook(notebookId, ctx.userId)
        : await model.findAllByUser(ctx.userId)
    );
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const body = await parseBody(req, createSectionSchema);
  if (isResponse(body)) return body;

  try {
    return ok(await new NotebookSectionModel(ctx.supabase).create(body.data, ctx.userId), 201);
  } catch (e) {
    return errorResponse(e);
  }
}
