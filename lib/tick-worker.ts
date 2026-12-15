/**
 * Worker mínimo que emite un mensaje cada `ms`. Se crea desde un Blob para no
 * necesitar un archivo aparte ni configuración del bundler. Devuelve null si el
 * navegador no lo permite, y el llamador usa entonces un setInterval normal.
 *
 * Los Workers no sufren el recorte de temporizadores de las pestañas ocultas.
 * Lo usan el reloj de estudio y la cuenta atrás de la pausa activa.
 */
export function createTickWorker(ms: number): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    const src = `setInterval(() => postMessage(0), ${ms});`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    return worker;
  } catch {
    return null;
  }
}
