/**
 * Reglas puras del autoguardado (texto de las páginas y tinta).
 *
 * El guardado solo se hace si lo que se va a guardar cambió de verdad: se
 * compara una instantánea serializada de forma estable con la última que se
 * guardó. Así un re-render, un cambio de estado o volver de segundo plano
 * nunca provocan una petición.
 */

export type AutosaveStatus = 'saved' | 'saving' | 'unsaved' | 'offline';

/** Primera espera tras un fallo, y tope de la espera creciente. */
const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      // JSON.stringify omite los undefined; se omiten igual aquí para que
      // `{ a: undefined }` y `{}` den la misma instantánea.
      if (v !== undefined) out[key] = stable(v);
    }
    return out;
  }
  return value;
}

/**
 * Serialización estable de lo que se guarda: las claves de los objetos (a
 * cualquier profundidad) van en orden alfabético, así el orden en que se
 * construyó el objeto no cambia la instantánea. El orden de los arrays sí
 * importa (es contenido).
 */
export function snapshotOf(fields: Record<string, unknown>): string {
  return JSON.stringify(stable(fields));
}

/** Hay que guardar solo si la instantánea actual difiere de la última guardada. */
export function shouldSave(lastSaved: string | null, current: string): boolean {
  return lastSaved !== current;
}

/** Espera antes del reintento número `attempt` (desde 0): 2 s, 4 s, 8 s, 16 s… con tope de 30 s. */
export function retryDelay(attempt: number): number {
  const n = Math.max(0, Math.floor(Number.isFinite(attempt) ? attempt : 0));
  // 2^n crece rápido: se corta antes de calcular para no llegar a Infinity.
  if (n >= 5) return RETRY_MAX_MS;
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** n);
}
