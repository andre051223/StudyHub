/**
 * @deprecated API de carpetas, obsoleta desde la migración 011: las carpetas
 * se convirtieron en cuadernos (usar /api/notebooks y /api/sections). Se
 * mantiene hasta eliminar la tabla `folders` en una migración posterior.
 */
import { NextRequest } from 'next/server';
import { FolderModel } from '@/lib/models';
import { updateFolderSchema, uuid } from '@/lib/api/schemas';
import { getAuthContext, parseBody, isResponse, ok, err, errorResponse } from '@/lib/api/helpers';

/** Valida el segmento de ruta antes de tocar la base. */
async function resolveId(params: Promise<{ id: string }>) {
  const { id } = await params;
  return uuid.safeParse(id).success ? id : null;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const id = await resolveId(params);
  if (!id) return err('Identificador inválido.', 400);

  try {
    const model = new FolderModel(ctx.supabase);
    const item = await model.findById(id, ctx.userId);
    if (!item) return err('Carpeta no encontrada', 404);
    return ok(item);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const id = await resolveId(params);
  if (!id) return err('Identificador inválido.', 400);

  const body = await parseBody(req, updateFolderSchema);
  if (isResponse(body)) return body;

  try {
    const model = new FolderModel(ctx.supabase);
    return ok(await model.update(id, body.data, ctx.userId));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (isResponse(ctx)) return ctx;

  const id = await resolveId(params);
  if (!id) return err('Identificador inválido.', 400);

  try {
    const model = new FolderModel(ctx.supabase);
    await model.delete(id, ctx.userId);
    return ok({ deleted: true });
  } catch (e) {
    return errorResponse(e);
  }
}
