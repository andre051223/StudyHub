/**
 * Id de un trazo u objeto. `crypto.randomUUID` solo existe en contextos
 * seguros (HTTPS o localhost): al abrir la app desde la tablet por la IP de
 * la red local (http://192.168…) no está disponible, de ahí el respaldo.
 */
export function newInkId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // Contexto no seguro: se sigue con el respaldo.
    }
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}
