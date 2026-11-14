import { NextRequest } from 'next/server';
import { NotebookModel } from '@/lib/models';
import { createNotebookSchema } from '@/lib/api/schemas';
import { getAuthContext, parseBody, isResponse, ok, errorResponse } from '@/lib/api/helpers';

/** Cuadernos del usuario con sus contadores de secciones y páginas. */
export async function GET() {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  try {
    const model = new NotebookModel(ctx.supabase);
    return ok(await model.findAllWithStats(ctx.userId));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const body = await parseBody(req, createNotebookSchema);
  if (isResponse(body)) return body;

  try {
    const model = new NotebookModel(ctx.supabase);
    return ok(await model.create(body.data, ctx.userId), 201);
  } catch (e) {
    return errorResponse(e);
  }
}
