# Prompt para Claude Code: corrección del sistema de Notas en tablet

> Cómo usarlo: abre Claude Code en IntelliJ IDEA con el proyecto StudyHub y escribe:
> `Lee @markdown/prompt-correccion-notas-tablet.md y aplica las tres correcciones en el orden indicado.`

---

## Contexto

Lee primero `@markdown/Claude.md` (arquitectura y convenciones). El sistema de Notas (commits `08b66ba` a `cda11d4`) tiene tres errores que lo hacen inutilizable en tablet. **Las causas ya están identificadas en el código**, con archivo y línea. No las investigues de nuevo ni propongas alternativas: aplica las soluciones descritas, en este orden, y cierra cada una con sus criterios de aceptación.

Reglas generales:

- Interfaz y comentarios en español con ortografía completa (tildes, ¿ ¡). Escribe el carácter real, nunca entidades HTML.
- No hagas commits. Al terminar cada corrección, ejecuta `npm run lint`, `npm run test` y `npm run build`, y propón el mensaje de commit en español.
- No agregues dependencias nuevas.
- No cambies el esquema de la base de datos: ninguna de las tres correcciones lo necesita.

---

## Corrección 1. Bucle "Guardado / Guardando" y alertas acumuladas

### Causa (confirmada)

1. **Bucle de autoguardado en `components/notes/NoteEditor.tsx`, líneas 202 a 206.** El efecto depende de `saveStatus`:

   ```ts
   useEffect(() => {
     if (saveStatus === 'saved') return;
     scheduleAutosave();
   }, [title, tags, saveStatus, scheduleAutosave]);
   ```

   `doSave()` pone `saveStatus` en `'saving'`; como `'saving' !== 'saved'`, el efecto vuelve a ejecutarse y programa **otro** guardado 1 s después. Ese guardado vuelve a pasar por `'saving'` y programa el siguiente. Resultado: un `UPDATE` a `notes` cada segundo, para siempre, aunque nada haya cambiado (y `updated_at` se reescribe cada segundo).

2. **`const supabase = createClient()` sin memorizar en la línea 112.** Cambia la identidad de `doSave` y `scheduleAutosave` en cada render y vuelve a disparar el efecto anterior.

3. **Alertas acumuladas.** Cuando la tablet deja la app en segundo plano, el bucle sigue corriendo; las peticiones fallan o se congelan, y cada fallo ejecuta `toast.error(...)` sin identificador (`NoteEditor.tsx` línea 191 y `useCanvasPersistence.ts` líneas 107, 120 y 145). Al volver, Sonner muestra todas las alertas encoladas.

### Solución

**1.1 Crear `lib/autosave.ts` (funciones puras, con tests en `lib/autosave.test.ts`):**

- `snapshotOf(fields): string`: serialización estable (`JSON.stringify` con claves en orden fijo) de lo que se guarda.
- `shouldSave(lastSaved: string | null, current: string): boolean`: `true` solo si son distintos.
- `retryDelay(attempt: number): number`: espera creciente 2 s, 4 s, 8 s, 16 s, con tope de 30 s.

Tests obligatorios: dos instantáneas iguales no generan guardado; el orden de las claves no altera la instantánea; `retryDelay` respeta el tope.

**1.2 Crear `hooks/useAutosave.ts`**, reutilizable, con esta API:

```ts
const { status, markDirty, flush } = useAutosave({
  getSnapshot: () => string,      // lee por ref, nunca de un closure congelado
  save: () => Promise<boolean>,   // true si guardó, false si falló
  delayMs: 1000,
  errorToastId: 'note-save-error',
});
```

Comportamiento exacto:

- **Sin efecto que dependa del estado.** El guardado solo se programa cuando alguien llama a `markDirty()`. El estado nunca dispara un guardado.
- Antes de cada petición compara la instantánea actual con la última guardada con `shouldSave`. Si son iguales, marca `'saved'` y **no** hace la petición.
- **Un guardado a la vez:** si llega `markDirty()` con una petición en curso, se anota como pendiente y se reprograma al terminar.
- **"Guardando…" sin parpadeo:** el estado `'saving'` solo se muestra si la petición tarda más de 400 ms. Si tarda menos, se pasa directo de `'unsaved'` a `'saved'`.
- **Sin conexión** (`navigator.onLine === false` o petición fallida): estado nuevo `'offline'`, sin toast. Reintenta con `retryDelay(intento)` y de inmediato con el evento `online`.
- **Segundo plano:** con `document.visibilityState === 'hidden'`, ejecuta `flush()` una sola vez y suspende reintentos y temporizadores. Con `visible`, los reanuda. Registra también `pagehide` para llamar a `flush()`.
- **Toasts deduplicados:** el error solo se muestra si la pestaña está visible y hay conexión, siempre con `toast.error(mensaje, { id: errorToastId })`, para que nunca haya más de uno. Al guardar con éxito, `toast.dismiss(errorToastId)`.
- `beforeunload` con `preventDefault()` **solo** si hay cambios reales sin guardar (la instantánea actual difiere de la última guardada).
- Limpia todos los temporizadores y escuchas al desmontar, y llama a `flush()` si hay cambios pendientes.

**1.3 Ajustar `components/notes/NoteEditor.tsx`:**

- Memoriza el cliente: `const supabase = useMemo(() => createClient(), []);`
- **Elimina** el efecto de las líneas 202 a 206 y el estado `saveStatus` local. Sustitúyelos por `useAutosave`, con `errorToastId: 'note-save-error'`.
- Llama a `markDirty()` desde: `onUpdate` del editor, el `onChange` del título, `addTag`, `removeTag` y `handleObjectsText`.
- Deja de llamar a `setSaveStatus('saving')` dentro de la función de guardado; el estado lo gestiona el hook.
- `onBlur` del título y `handleMove` usan `flush()`.
- La instantánea incluye `title`, `tags`, `content` (JSON de Tiptap) y `content_text`.
- La instantánea inicial (la de la nota tal como llega del servidor) se registra como "última guardada" al montar, para que abrir una página no provoque ningún guardado.

**1.4 Ajustar `components/notes/canvas/useCanvasPersistence.ts`** (mantén su control de versión y la combinación `mergeById`, que funcionan):

- Usa `retryDelay` y las mismas reglas de conexión y segundo plano del punto 1.2.
- Sustituye los `toast.error` de las líneas 107 y 120 por `toast.error(..., { id: 'ink-save-error' })`, solo con la pestaña visible y conexión.
- El aviso de combinación de la línea 145 pasa a `toast.warning(..., { id: 'ink-merge' })`.
- Expón el estado `'offline'` igual que el hook de texto.

**1.5 Indicador de estado en `NoteEditor.tsx`:**

- Añade `'offline'` al tipo `SaveStatus` y al cálculo de `shownStatus` (prioridad: `offline` > `unsaved` > `saving` > `saved`).
- Texto para `offline`: "Sin conexión · se guardará al reconectar", en ámbar.

**1.6 En `app/layout.tsx`:** agrega `visibleToasts={3}` al `<Toaster>` como red de seguridad.

### Criterios de aceptación

- Con una página abierta y sin tocar nada durante 60 s, la pestaña Network de DevTools muestra **cero** peticiones `PATCH` a `notes` y a `note_canvas`, y el indicador se queda fijo en "Guardado".
- Al escribir una frase, se hace **un** guardado 1 s después de la última tecla.
- Con el modo avión activo, al escribir aparece "Sin conexión · se guardará al reconectar" y **ningún** toast. Al desactivarlo, se guarda solo en menos de 3 s.
- Sales de la app en la tablet durante 5 minutos y vuelves: no aparece ninguna alerta acumulada.
- Abrir una página existente no genera ninguna petición de guardado.

---

## Corrección 2. Sin desplazamiento horizontal al hacer zoom en tablet

### Causa (confirmada)

1. **Falta `min-w-0` en la cadena de contenedores flex.** En `NoteEditor.tsx` línea 526, la fila `flex-1 flex min-h-0 relative` contiene a `InkWorkspace`, cuyo contenedor raíz (`InkWorkspace.tsx` línea 437, `flex-1 flex flex-col min-h-0`) **no** tiene `min-w-0`. En un contenedor flex en fila, un hijo tiene `min-width: auto`, es decir, nunca es más angosto que su contenido. La hoja tiene ancho fijo (`PAGE_WIDTH * scale`, con `shrink-0`), así que al hacer zoom `InkWorkspace` **se ensancha** junto con la hoja, en lugar de que el contenedor de scroll (`[data-ink-scroll]`, línea 450) se desborde. Ese contenedor queda tan ancho como la hoja: `scrollWidth === clientWidth` y **no existe** desplazamiento horizontal posible.
2. **`overscroll-contain` en `[data-ink-scroll]` (línea 450).** El desborde real queda en la página completa, pero `overscroll-behavior: contain` impide que el gesto horizontal pase del contenedor a la ventana. Por eso el gesto vertical funciona (el contenedor sí se desborda en alto) y el horizontal no.
3. **En modo texto, el pellizco hace zoom nativo del navegador** sobre toda la interfaz (`touchAction: 'auto'` en `NotePage.tsx` línea 754 y sin control de pellizco fuera del modo dibujo), en lugar de usar el zoom propio de la hoja.

### Solución

**2.1 Ancho de los contenedores:**

- `NoteEditor.tsx` línea 526: `flex-1 flex min-h-0 min-w-0 relative overflow-hidden`.
- `InkWorkspace.tsx` línea 437: `flex-1 flex flex-col min-h-0 min-w-0`.
- `InkWorkspace.tsx` línea 450 (`[data-ink-scroll]`): `flex-1 min-w-0 w-full overflow-auto overscroll-contain` y estilo `touchAction: 'pan-x pan-y'` (desplazamiento nativo en ambos ejes con el dedo y sin zoom nativo del navegador dentro de la hoja).
- Revisa también el contenedor intermedio `relative flex-1 min-h-0 flex flex-col` que envuelve al scroll (justo antes de la línea 450) y agrégale `min-w-0`.
- `NotePage.tsx` línea 725: cambia `w-full` por `w-max min-w-full`, para que el envoltorio mida exactamente lo que mide la hoja y se centre cuando cabe.

**2.2 Pellizco propio de la hoja en todos los modos:**

- Mueve el gesto de dos dedos de `NotePage` al contenedor `[data-ink-scroll]` en `InkWorkspace.tsx`, con escuchas `pointerdown`, `pointermove`, `pointerup` y `pointercancel` para `pointerType === 'touch'`. Funciona igual en modo texto, en modo dibujo y en el modo automático de la Corrección 3.
- Con dos dedos: zoom alrededor del **punto medio del pellizco**, no del centro de la vista. Fórmula: guarda el punto lógico bajo el punto medio al empezar (`(scrollLeft + midX) / scale`) y en cada movimiento ajusta `scrollLeft = puntoLógico * nuevaEscala - midX` (lo mismo en el eje Y).
- Durante el gesto, la escala vive en un estado local (`liveScale`). Llama a `update({ pageZoom })` de `useInkSettings` **solo al soltar**, porque hoy cada movimiento escribe en `localStorage` (`useInkSettings.ts` línea 154) y vuelve a calcular la resolución de los tres `<canvas>`.
- Elimina de `NotePage.tsx` el `scrollBy` manual de un dedo (`moveGesture`) cuando no sea necesario: con `touch-action: pan-x pan-y`, el desplazamiento de un dedo lo hace el navegador, con inercia, en ambos ejes. Conserva el desplazamiento manual solo en el modo "Solo dibujo", donde la hoja usa `touch-action: none`.

**2.3 Verificación incluida en el código:** en desarrollo (`process.env.NODE_ENV === 'development'`), al cambiar `scale`, registra en consola una sola línea con `scrollWidth`, `clientWidth` y `scale` del contenedor `[data-ink-scroll]`. Retírala antes de cerrar la corrección.

### Criterios de aceptación

- En la tablet, con zoom al 200 %, en modo texto y en modo dibujo: al arrastrar un dedo a la izquierda y a la derecha, la hoja se desplaza en horizontal hasta sus dos bordes, con inercia.
- Con DevTools remoto (`chrome://inspect` en el PC con la tablet conectada por USB): `document.querySelector('[data-ink-scroll]').scrollWidth > clientWidth` al hacer zoom.
- El pellizco agranda solo la hoja; la barra superior, la cinta y el panel de páginas no cambian de tamaño.
- El punto bajo los dedos se mantiene bajo los dedos durante el pellizco.
- En un PC con ventana angosta y zoom al 150 % aparece la barra de desplazamiento horizontal.

---

## Corrección 3. Lápiz y teclado al mismo tiempo

### Causa (confirmada)

El modo de entrada está atado a la pestaña de la cinta (`InkWorkspace.tsx`: `const mode = tab === DRAW_TAB ? 'draw' : 'text'`). Es excluyente:

- En "Dibujar", la capa de texto recibe `pointerEvents: 'none'` (`NotePage.tsx` línea 699) y `switchTab` hace `blur()` del editor, así que el teclado deja de escribir y el teclado virtual se cierra.
- En "Inicio" o "Insertar", el lápiz no dibuja. Con `autoSwitch`, el primer toque del lápiz **cambia de pestaña a "Dibujar"** y se pierde el teclado.

### Solución: modo de entrada independiente de la pestaña

**3.1 Nuevo ajuste `inputMode` en `useInkSettings.ts`:**

```ts
inputMode: 'auto' | 'draw' | 'text'; // por defecto 'auto'
```

| Modo | Lápiz (`pen`) | Dedo (`touch`) | Ratón | Teclado |
|---|---|---|---|---|
| `auto` (Lápiz y teclado) | Dibuja siempre, con la herramienta activa | Desplaza, hace zoom y coloca el cursor de texto | Escribe y selecciona texto | Escribe en el cursor |
| `draw` (Solo dibujo) | Dibuja | Dibuja (dos dedos: zoom y desplazamiento) | Dibuja | Sin efecto en la hoja |
| `text` (Solo texto) | Coloca el cursor y selecciona texto | Desplaza y coloca el cursor | Escribe y selecciona | Escribe |

- **Migración del ajuste guardado:** al leer `localStorage`, si `penOnly === true` o `autoSwitch === true`, usa `inputMode: 'auto'`. Elimina `penOnly` y `autoSwitch` del tipo `InkSettings` y sus casillas de `PenToolbar.tsx` (líneas 326 a 350).
- La pestaña de la cinta **ya no cambia el modo**: "Dibujar" solo muestra las herramientas de lápiz; "Inicio" e "Insertar" solo muestran las de texto. Elimina el `blur()` de `switchTab` y la llamada `onPenInTextMode`.

**3.2 Función pura de enrutamiento en `lib/ink/input.ts`** (con tests en `lib/ink/input.test.ts`):

```ts
export type PointerRoute = 'ink' | 'eraser' | 'text' | 'gesture' | 'object';

export function routePointer(args: {
  inputMode: 'auto' | 'draw' | 'text';
  pointerType: string;     // 'pen' | 'touch' | 'mouse'
  buttons: number;         // e.buttons
  onObject: boolean;       // el destino está dentro de [data-canvas-object]
  activeTouches: number;   // dedos ya apoyados
}): PointerRoute;
```

Reglas: botón lateral (`buttons & 2`) o extremo borrador (`buttons & 32`) del lápiz → `'eraser'` en `auto` y `draw`; sobre un objeto → `'object'`; un segundo dedo → `'gesture'`; el resto según la tabla 3.1. Un test por cada fila y columna de la tabla.

**3.3 Captura en `NotePage.tsx`:**

- La capa de texto queda **siempre** con `pointerEvents: 'auto'`, salvo en `inputMode === 'draw'`.
- `touch-action` de la hoja: `none` en `draw`; `pan-x pan-y` en `auto` y `text`.
- `onPointerDownCapture` llama a `routePointer`. Si devuelve `'ink'` o `'eraser'`:
  1. `e.preventDefault()` y `e.stopPropagation()`. Esto suprime los eventos de ratón de compatibilidad, así el cursor de texto no se mueve, el editor no pierde el foco y el teclado virtual sigue abierto.
  2. `pageRef.current.setPointerCapture(e.pointerId)` y empieza el trazo con `beginInteraction`.
- **Impedir que el lápiz desplace la hoja en modo `auto`:** con `touch-action: pan-x pan-y`, Chrome para Android también desplaza con el lápiz y cancela el trazo (`pointercancel`). Para evitarlo, registra en `pageRef` escuchas nativas `touchstart` y `touchmove` con `{ passive: false }` (con `addEventListener` en un `useEffect`, no con props de React, que son pasivas). Si el último `pointerdown` fue de tipo `pen` y sigue activo, llama a `e.preventDefault()`. Guarda en un `ref` el `pointerType` del puntero activo, asignado en `pointerdown` (que se dispara antes que `touchstart`) y limpiado en `pointerup` o `pointercancel`.
- `Ctrl+Z` / `Ctrl+Y` en modo `auto`: guarda en un `ref` la última capa modificada (`'ink'` al confirmar un trazo, `'text'` en `onUpdate` de Tiptap) y deshaz en esa capa. Si la última fue texto, deja actuar a Tiptap.

**3.4 Selector visible en la barra superior de `NoteEditor.tsx`**, junto al indicador de guardado:

- Control segmentado de tres botones con iconos de `lucide-react` y texto: "Lápiz y teclado" (`PenLine` + `Keyboard`), "Solo dibujo" (`PenLine`), "Solo texto" (`Type`).
- `role="radiogroup"`, cada botón con `role="radio"` y `aria-checked`, y botones de al menos 44 × 44 px en pantallas táctiles (`pointer-coarse:`).
- En pantallas de menos de 640 px, solo los iconos, con `aria-label` y `title`.
- Atajo de teclado `Alt+M` para alternar los tres modos.
- La primera vez que se detecte un lápiz (`pointerType === 'pen'`) con el ajuste nunca cambiado a mano, muestra un toast con id `'input-mode-hint'`: "Modo lápiz y teclado activo: el lápiz dibuja y el teclado escribe."

### Criterios de aceptación

- En la tablet con teclado (físico o virtual) en "Lápiz y teclado": escribes una frase, dibujas con el S Pen sobre la hoja y sigues escribiendo **sin tocar ningún botón**. El texto continúa donde estaba el cursor y el teclado virtual no se cierra.
- En "Lápiz y teclado", el dedo nunca dibuja, desplaza en ambos ejes y un toque coloca el cursor.
- Al dibujar con el lápiz en "Lápiz y teclado", la hoja no se desplaza y el trazo no se corta.
- El botón lateral del S Pen borra en "Lápiz y teclado" y en "Solo dibujo".
- `Ctrl+Z` deshace lo último hecho, sea trazo o texto.
- En un PC sin lápiz: "Lápiz y teclado" se comporta como hoy en modo texto, y "Solo dibujo" permite dibujar con el ratón.

---

## Cierre

1. Actualiza la sección de Notas de `markdown/Claude.md`: el hook `useAutosave`, `lib/autosave.ts`, `lib/ink/input.ts`, el ajuste `inputMode` y la regla de `min-w-0` en contenedores flex con contenido de ancho fijo.
2. Ejecuta `npm run lint`, `npm run test` y `npm run build` sin errores ni avisos nuevos.
3. Entrégame la lista de verificación manual en la tablet con los criterios de aceptación de las tres correcciones. Para probar en la red local, usa `npm run dev -- -H 0.0.0.0` y abre `http://<IP-del-PC>:3000` en la tablet.
