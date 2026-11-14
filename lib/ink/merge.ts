/**
 * Combinación a tres bandas por id, para cuando otra pestaña guardó la misma
 * página (conflicto de `note_canvas.version`).
 *
 * - `base`: lo último que esta pestaña sabe que estaba guardado.
 * - `local`: lo que hay ahora en esta pestaña.
 * - `remote`: lo que guardó la otra pestaña.
 *
 * Reglas: lo que esta pestaña borró desde `base` sigue borrado; lo que añadió
 * o cambió se conserva (gana local); lo que la otra pestaña añadió o cambió y
 * aquí no se tocó, entra. Así no se pierde el trabajo de ninguna de las dos.
 */
export function mergeById<T extends { id: string }>(base: T[], local: T[], remote: T[]): T[] {
  const baseById = new Map(base.map((x) => [x.id, x]));
  const localById = new Map(local.map((x) => [x.id, x]));
  const deletedLocally = new Set(base.filter((x) => !localById.has(x.id)).map((x) => x.id));

  const result: T[] = [];
  const seen = new Set<string>();

  for (const r of remote) {
    if (deletedLocally.has(r.id)) continue;
    const l = localById.get(r.id);
    const b = baseById.get(r.id);
    // Cambiado aquí respecto a la base: gana local. Si no, el remoto.
    result.push(l && l !== b ? l : r);
    seen.add(r.id);
  }
  for (const l of local) {
    if (seen.has(l.id)) continue;
    // Estaba en la base y el remoto lo borró: si aquí no se tocó, se respeta
    // el borrado; si se modificó, se conserva.
    const b = baseById.get(l.id);
    if (b && l === b) continue;
    result.push(l);
  }
  return result;
}
