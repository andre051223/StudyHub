import type { createClient } from '@/lib/supabase/client';
import { isValidImageSrc, MAX_IMAGE_DATA_URL } from '@/lib/canvas/objects';

/**
 * Imágenes de las páginas: lo que llega al pegar (Ctrl+V), al elegir un
 * archivo con «Insertar › Imagen» o al soltarlo sobre la hoja. Cada imagen
 * se convierte en un objeto flotante de la hoja (`type: 'image'`) que se
 * mueve, se redimensiona y se gira como las formas.
 */

/** Una imagen por insertar: un archivo (se sube) o una URL ya hecha. */
export type ImageSource =
  | { kind: 'file'; file: Blob; name: string }
  /** `width`: ancho lógico con el que debe entrar (al hacer flotante una imagen del texto). */
  | { kind: 'url'; src: string; alt: string; width?: number };

/** Inserta imágenes flotantes, opcionalmente centradas en un punto de la pantalla; true si entró alguna. */
export type InsertImages = (sources: ImageSource[], atClient?: { x: number; y: number }) => Promise<boolean>;

type Supabase = ReturnType<typeof createClient>;

const BUCKET = 'notes-images';

/**
 * Imágenes del portapapeles o de lo que se suelta. Devuelve `null` si lo
 * pegado trae texto: entonces es un fragmento (de una web, de Word…) y lo
 * pega el editor de texto como siempre.
 *
 * Al copiar una imagen, el navegador suele dar el archivo y además un HTML
 * con `<img src="…">`: se prefiere el archivo, que se sube a nuestro
 * almacenamiento y no depende de que la web de origen siga en pie.
 */
export function imagesFromTransfer(dt: DataTransfer | null): ImageSource[] | null {
  if (!dt) return null;
  const html = dt.getData('text/html');
  let htmlImages: ImageSource[] = [];
  if (html) {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    if ((parsed.body.textContent ?? '').trim().length > 0) return null;
    htmlImages = Array.from(parsed.querySelectorAll('img'))
      .map((img) => ({ kind: 'url' as const, src: img.getAttribute('src') ?? '', alt: img.getAttribute('alt') ?? '' }))
      .filter((i) => i.src.startsWith('data:image/') || isValidImageSrc(i.src));
  } else if (dt.getData('text/plain').trim()) {
    return null;
  }

  const files: ImageSource[] = Array.from(dt.files)
    .filter((f) => f.type.startsWith('image/'))
    .map((f) => ({ kind: 'file', file: f, name: f.name }));
  if (files.length > 0) return files;
  return htmlImages.length > 0 ? htmlImages : null;
}

function extensionFor(type: string): string {
  const sub = type.split('/')[1]?.split('+')[0] ?? 'png';
  return sub === 'jpeg' ? 'jpg' : sub.replace(/[^a-z0-9]/gi, '') || 'png';
}

/** Nombre de archivo seguro para la ruta del almacenamiento. */
function storageName(name: string, type: string): string {
  const base = name.replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'imagen';
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${base}.${extensionFor(type)}`;
}

/** Sube la imagen a `notes-images/<usuario>/…` y devuelve su URL pública, o null si falla. */
export async function uploadNoteImage(supabase: Supabase, userId: string, file: Blob, name: string): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const path = `${userId}/${storageName(name, file.type || 'image/png')}`;
  try {
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, cacheControl: '31536000' });
    if (error) return null;
    return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  } catch {
    return null;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(src: string): Promise<Blob> {
  return (await fetch(src)).blob();
}

/** Tamaño real de la imagen; 0 × 0 si no carga (la caja usa entonces un tamaño por defecto). */
export function measureImage(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    const done = (width: number, height: number) => resolve({ width, height });
    const timer = setTimeout(() => done(0, 0), 8000);
    img.onload = () => {
      clearTimeout(timer);
      done(img.naturalWidth, img.naturalHeight);
    };
    img.onerror = () => {
      clearTimeout(timer);
      done(0, 0);
    };
    img.src = src;
  });
}

/**
 * Deja la imagen lista para guardar: los archivos y las `data:` se suben al
 * almacenamiento; si no se puede (sin conexión), las pequeñas se incrustan
 * como `data:` para no perderlas. Devuelve null si no hay forma de guardarla.
 */
export async function resolveImageSource(
  supabase: Supabase,
  userId: string,
  source: ImageSource
): Promise<{ src: string; alt: string } | null> {
  if (source.kind === 'url' && !source.src.startsWith('data:')) return { src: source.src, alt: source.alt };
  let blob: Blob;
  let name: string;
  let alt = '';
  if (source.kind === 'file') {
    blob = source.file;
    name = source.name;
  } else {
    try {
      blob = await dataUrlToBlob(source.src);
    } catch {
      return null;
    }
    name = 'imagen';
    alt = source.alt;
  }
  const uploaded = await uploadNoteImage(supabase, userId, blob, name);
  if (uploaded) return { src: uploaded, alt };
  // Base64 ocupa ~4/3 del archivo.
  if (blob.size * 1.37 > MAX_IMAGE_DATA_URL) return null;
  const dataUrl = source.kind === 'url' ? source.src : await blobToDataUrl(blob);
  return isValidImageSrc(dataUrl) ? { src: dataUrl, alt } : null;
}
