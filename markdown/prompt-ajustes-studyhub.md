# Prompt para Claude Code: reloj de Colombia, Notas con lápiz y Desarrollo personal

> Cómo usarlo: abre Claude Code en IntelliJ IDEA con el proyecto StudyHub, activa el modo plan (Shift+Tab hasta ver "plan mode") y escribe:
> `Lee @markdown/prompt-ajustes-studyhub.md y ejecútalo por fases, empezando por la Fase 0.`

---

## Rol y contexto

Actúa como desarrollador senior full-stack sobre StudyHub (Next.js 16 App Router, React 19, TypeScript estricto, Tailwind v4, Supabase con RLS, Tiptap 3, Recharts 3, @dnd-kit, Zod 4, Vitest 4).

Antes de escribir código, lee completo `@markdown/Claude.md`. Es la referencia de arquitectura y convenciones del proyecto y está fuera de la raíz, así que no se carga solo. Respeta en especial:

- La separación por capas de la §5: modelos en `lib/models/`, esquemas Zod únicos en `lib/api/schemas.ts`, Server Actions con `ActionResult`, route handlers con `getAuthContext() → parseBody() → modelo → ok() / errorResponse()`.
- La regla de escritura de la §5.5: si toca una regla de negocio va por Server Action; si es un cambio de estado de alta frecuencia va directo a Supabase con actualización optimista.
- Las reglas de fechas de la §5.6: agrupar días con `localDayKey()` y nunca con `toISOString().slice(0, 10)`. Los tests corren con `TZ=America/Bogota`.
- UI sensible al tema: usar siempre `var(--color-surface)`, `var(--color-text)`, `var(--color-gray-border)` y demás tokens de `app/globals.css`; nada de colores fijos salvo el verde de marca.
- Toda la interfaz en español con ortografía completa: tildes (también en mayúsculas), signos de apertura ¿ ¡, mayúscula solo al inicio de la frase ("Nuevo cuaderno", no "Nuevo Cuaderno").

Fecha de referencia del proyecto: viernes 13/11/2026.

---

## Reglas de trabajo

1. Trabaja por fases. Al cerrar cada fase ejecuta `npm run lint`, `npm run test` y `npm run build`, corrige lo que falle y detente para que yo revise. No avances a la siguiente fase sin mi confirmación.
2. No hagas commits. Al final de cada fase propón el mensaje de commit en español y yo lo ejecuto.
3. Las migraciones SQL se crean en `supabase/migrations/` y yo las ejecuto a mano en el SQL Editor de Supabase. Avísame en cada fase qué migración debo correr y en qué orden.
4. Antes de instalar una dependencia, dime cuál es, su licencia y para qué la necesitas. Verifica la API contra la versión instalada en `node_modules` y no contra tu memoria (por ejemplo, Tiptap 3 movió extensiones dentro de `StarterKit` y de `@tiptap/extension-text-style`).
5. Convenciones de nombres: rutas URL, tablas, columnas y migraciones en ASCII y minúsculas (`/desarrollo-personal`, `010_notebooks.sql`). Los componentes siguen la convención actual del proyecto (`PascalCase.tsx`), por consistencia con el código existente.
6. Escribe el carácter real en el código (á, ñ, ¿); nunca entidades HTML como `&oacute;`.
7. Si encuentras una contradicción entre este prompt y el código real, detente y pregúntame en lugar de suponer.

---

## Fase 0. Análisis y plan (sin escribir código)

1. Recorre `app/(app)/`, `components/notes/`, `components/dashboard/`, `components/shared/Navbar.tsx`, `lib/models/`, `lib/api/schemas.ts`, `lib/types.ts`, `lib/stats.ts`, `lib/offline.ts`, `proxy.ts`, `lib/supabase/middleware.ts`, `app/manifest.ts`, `components/shared/CommandPalette.tsx`, `app/page.tsx`, `components/landing/mockups.tsx` y las migraciones 001 a 009.
2. Entrega un plan con: archivos a crear, archivos a modificar, migraciones nuevas, dependencias nuevas, riesgos detectados y el orden de ejecución. Incluye la lista de todos los lugares que hoy dependen de `folders` o `folder_id`.
3. Espera mi aprobación.

---

## Fase 1. Reloj con la hora exacta de Colombia en el dashboard

**Ubicación:** `app/(app)/dashboard/page.tsx`, en el `<header>` que hoy contiene "Hola, {firstName}" y `<LocalDate />`. El reloj va a la derecha del saludo y la fecha, en la misma fila (`flex items-center justify-between gap-4 flex-wrap`). En pantallas angostas baja debajo de la fecha sin desbordarse.

**Requisitos funcionales:**

- Muestra horas, minutos y segundos de Colombia en formato 24 h (`HH:MM:SS`), sin importar la zona horaria del dispositivo. Usa `Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })`.
- Etiqueta pequeña encima o al lado: "Hora de Colombia".
- Hora exacta, no la del reloj del dispositivo: crea `app/api/time/route.ts` (dinámico, `Cache-Control: no-store`) que devuelva `{ now: Date.now() }`. El cliente calcula el desfase entre servidor y dispositivo corrigiendo la mitad del tiempo de ida y vuelta, y lo aplica a cada tic. Resincroniza cada 10 minutos y al volver a la pestaña (`visibilitychange`). Si la petición falla, usa el reloj del dispositivo sin mostrar error.
- El tic se alinea al cambio de segundo (`setTimeout` hasta el próximo segundo exacto y luego cada 1000 ms), para que el segundero no se vea atrasado ni salte.

**Requisitos técnicos:**

- Componente cliente aislado `components/dashboard/ColombiaClock.tsx`, para que el re-render de cada segundo no afecte al resto del dashboard.
- Sigue el patrón de `LocalDate.tsx`: `useSyncExternalStore` con snapshot de servidor `null`, para evitar el desajuste de hidratación (el servidor corre en UTC). Mientras llega el valor, reserva el ancho con un marcador invisible para que el header no salte.
- Limpia temporizadores al desmontar.

**Estilo:**

- Texto en verde de marca `var(--color-primary)`, `font-variant-numeric: tabular-nums` para que los dígitos no bailen, peso 500 a 700, tamaño visible sin competir con el saludo.
- Marco con borde `1px` o `1.5px` en `var(--color-primary)` (o su versión con 40 % de opacidad), bordes semirredondeados `rounded-lg` (8 px, igual a `--radius-md`), fondo `var(--color-surface)`, relleno horizontal cómodo.
- Debe verse bien en modo claro y oscuro.
- Accesibilidad: usa `<time dateTime="...">`, `aria-label="Hora actual en Colombia"` y `aria-live="off"` para que el lector de pantalla no anuncie cada segundo.

**Criterio de aceptación:** con el sistema operativo configurado en otra zona (por ejemplo, Madrid), el reloj sigue mostrando la hora de Bogotá; con el reloj del dispositivo adelantado 3 minutos, el reloj sigue mostrando la hora correcta.

---

## Fase 2. Nueva sección "Desarrollo personal" con tracker de hábitos

### 2.1 Navegación y rutas

- Ruta: `app/(app)/desarrollo-personal/page.tsx` (Server Component para la carga inicial) + `components/habits/HabitsClient.tsx`.
- En `components/shared/Navbar.tsx`, agrega el enlace "Desarrollo personal" en `NAV_LINKS` **antes** de "Notas", con un icono de `lucide-react` coherente (sugerencia: `Sprout`). Debe aparecer también en el menú móvil.
- Protege la ruta en `proxy.ts` (matcher `'/desarrollo-personal/:path*'`) y en `isProtectedRoute` de `lib/supabase/middleware.ts`.
- Agrega la acción "Ir a Desarrollo personal" en `CommandPalette.tsx` y un acceso directo en `app/manifest.ts`.

### 2.2 Modelo de datos (migración `010_habits.sql`)

Sigue el patrón de la migración 005: RLS activado, políticas granulares `SELECT / INSERT / UPDATE / DELETE` con `WITH CHECK`, `user_id uuid NOT NULL DEFAULT auth.uid()`.

**`habits`**

| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → auth.users | |
| name | text | 1 a 80 caracteres, recortado |
| color | text | hex `^#[0-9a-fA-F]{6}$`, por defecto `#67b31f` |
| icon | text | nombre de icono de lucide, opcional |
| kind | enum `habit_kind` | `boolean` (sí/no) o `quantity` (meta numérica) |
| target_value | numeric | obligatorio y > 0 si `kind = 'quantity'`; `null` si es `boolean` (CHECK) |
| unit | text | opcional, máximo 20 caracteres (por ejemplo, "vasos", "min", "páginas") |
| schedule_days | smallint[] | días programados, 0 = domingo a 6 = sábado; no vacío; por defecto los 7 días |
| start_date | date | por defecto la fecha local de creación |
| archived_at | timestamptz | `null` = activo; archivar conserva el historial |
| position | integer | orden manual |
| created_at | timestamptz | |

**`habit_logs`**

| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| habit_id | uuid FK → habits ON DELETE CASCADE | |
| user_id | uuid | igual que en las demás tablas |
| log_date | date | día de calendario local del usuario, **nunca** timestamptz |
| value | numeric | ≥ 0; en hábitos `boolean` se guarda 1 o 0 |
| created_at / updated_at | timestamptz | |
| | UNIQUE (habit_id, log_date) | permite `upsert` idempotente |

### 2.3 Capas

- Tipos en `lib/types.ts`: `Habit`, `HabitLog`, `HabitKind`.
- `lib/models/HabitModel.ts` extendiendo `BaseModel` y exportado en `lib/models/index.ts`: `findAllByUser`, `create`, `update`, `archive`, `restore`, `delete`, `reorder`, `findLogs(userId, from, to)`.
- Esquemas Zod en `lib/api/schemas.ts`: `createHabitSchema`, `updateHabitSchema`, `upsertHabitLogSchema` (con la regla cruzada de `kind` y `target_value`).
- Server Actions en `app/(app)/desarrollo-personal/actions.ts` para crear, editar, archivar, eliminar y reordenar hábitos.
- Marcar un día o escribir un valor va **directo a Supabase** con `upsert` sobre `(habit_id, log_date)` y actualización optimista (es un cambio de estado de alta frecuencia; los CHECK de la base protegen los datos). Si falla, revierte la celda y muestra un toast.
- API REST: `app/api/habits/route.ts` y `app/api/habits/[id]/route.ts` con el patrón de los demás recursos.

### 2.4 Métricas: `lib/habits.ts` como fuente única

Funciones puras que reciben `now` por parámetro, igual que `lib/stats.ts`, con su archivo `lib/habits.test.ts`. Ninguna pantalla calcula métricas de hábitos por su cuenta.

Definiciones:

- **Día evaluable** de un hábito: está en `schedule_days`, es ≥ `start_date`, es ≤ hoy (local) y es anterior a `archived_at` si existe. Los días futuros y los no programados no cuentan, ni a favor ni en contra.
- **Cumplimiento de un hábito en un día:** `boolean` → 1 si `value = 1`, si no 0. `quantity` → `min(value / target_value, 1)` (cumplimiento parcial; 6 de 8 vasos = 75 %). Se considera "cumplido" cuando llega a 1.
- **Cumplimiento diario (%)** = promedio de los cumplimientos de todos los hábitos evaluables ese día.
- **Semanal, mensual y anual (%)** = suma de cumplimientos ÷ número de días evaluables en el periodo. Semana de lunes a domingo (reutiliza `startOfLocalWeek` de `lib/stats.ts`); mes y año calendario (`startOfLocalMonth`, `startOfLocalYear`).
- **Racha actual y mejor racha** por hábito, contando solo días evaluables: un día no programado no rompe la racha.
- Agrupa siempre con `localDayKey()`.

Tests obligatorios: hábito con días libres que no penaliza, hábito cuantitativo parcial, hábito archivado a mitad de mes, cambio de mes y de año, y la regresión de las 19:30 en Colombia que no debe caer en el día siguiente.

### 2.5 Interfaz

**Inicio del tracker:** la vista arranca en el mes calendario actual (noviembre de 2026). Los días anteriores a la fecha de inicio (13/11/2026 para la cuenta actual, o el `start_date` más antiguo del usuario) se muestran bloqueados y atenuados. Navegación con flechas a meses siguientes y anteriores, sin permitir ir antes del inicio.

**Bloques de la pantalla:**

1. **Tarjetas de métricas** en una fila: "Hoy", "Esta semana", "Este mes", "Este año". Cada una con porcentaje grande, barra de progreso y comparación con el periodo anterior cuando exista (por ejemplo, "+12 % frente a la semana pasada").
2. **Tracker mensual en cuadrícula:** filas = hábitos (con color, icono, nombre y racha actual); columnas = días del mes con número y letra del día. Hoy resaltado con el verde de marca. Celda de hábito `boolean`: clic o toque alterna cumplido. Celda `quantity`: toque abre un control pequeño con botones − y + y campo numérico, y la celda se rellena en proporción al avance. Columna final con el porcentaje mensual del hábito. Fila final con el porcentaje diario de todos los hábitos. Encabezado fijo y desplazamiento horizontal en móvil.
3. **Gráfica de cumplimiento** con Recharts: barras del porcentaje diario del mes y línea con el promedio semanal. Selector Semana / Mes / Año.
4. **Mapa de calor anual** de cumplimiento diario, con la misma lógica visual de `components/timer/StudyHeatmap.tsx`.
5. **Gestión de hábitos:** botón "Nuevo hábito" que abre `Modal` con nombre, color, icono, tipo (sí/no o cuantitativo), meta y unidad (solo si es cuantitativo), días programados (chips L M M J V S D) y fecha de inicio. Editar, archivar, restaurar y eliminar (con `useConfirm`). Reordenar arrastrando con `@dnd-kit`.

**Estado vacío:** cuando no hay hábitos, una tarjeta con explicación breve y el botón para crear el primero.

Accesibilidad: cada celda es un `button` con `aria-label` del tipo "Leer 30 min, 14 de noviembre: 20 de 30 min" y `aria-pressed` en los hábitos sí/no; navegación con flechas del teclado dentro de la cuadrícula.

---

## Fase 3. Notas: de carpetas a cuadernos (datos y navegación)

### 3.1 Estructura

Jerarquía tipo OneNote: **Cuaderno → Sección → Página**. Una página sigue siendo una fila de `notes`, así se conservan intactos los enlaces `/notes/[noteId]`, la última nota del dashboard, la búsqueda global `search_everything`, la copia sin conexión (`lib/offline.ts`) y la API `/api/notes`.

### 3.2 Migración `011_notebooks.sql`

**`notebooks`**: `id`, `user_id`, `name` (1 a 60), `color` (hex, CHECK igual al de categorías), `default_paper` (enum `paper_type`), `position`, `created_at`, `updated_at`.

**`notebook_sections`**: `id`, `notebook_id` (FK ON DELETE CASCADE), `user_id`, `name` (1 a 60), `color` (hex), `position`, `created_at`.

**Cambios en `notes`:**
- `section_id uuid` FK → `notebook_sections` ON DELETE CASCADE.
- `paper_type` enum `paper_type`: `blank`, `ruled`, `grid`, `dotted`; por defecto `ruled`.
- `paper_spacing` smallint (separación de renglones o cuadros en px lógicos; CHECK 16 a 64; por defecto 32).
- `position integer` para ordenar páginas dentro de la sección.

**`note_canvas`** (tinta y objetos, separados del texto para que los listados y la búsqueda no carguen trazos pesados): `note_id` PK y FK → notes ON DELETE CASCADE, `user_id`, `strokes jsonb` (por defecto `'[]'`), `objects jsonb` (formas, gráficas; por defecto `'[]'`), `page_height integer`, `version integer` (para detectar escrituras concurrentes entre pestañas), `updated_at`.

Todas con RLS granular, igual que la migración 005.

**Migración de datos (sin pérdida):**
1. Cada carpeta existente se convierte en un cuaderno con el mismo nombre y color, con una sección "General".
2. Las notas de cada carpeta pasan a esa sección.
3. Las notas sin carpeta (la bandeja "Inbox" actual) pasan a un cuaderno "Notas rápidas" con sección "General", creado solo para los usuarios que tengan notas sueltas.
4. Al terminar el traspaso, `notes.section_id` queda `NOT NULL`.
5. **No borres** la tabla `folders` ni la columna `folder_id` en esta migración. Retira su uso del código, marca `FolderModel` y `/api/folders` como obsoletos en un comentario y deja la eliminación para una migración posterior, cuando yo confirme que todo funciona.
6. La migración debe poder ejecutarse una sola vez sin duplicar cuadernos (protege con comprobaciones de existencia) y debe ir dentro de una transacción.

Para usuarios nuevos, `NotebookModel.ensureDefaultNotebook(userId)` crea "Notas rápidas" con su sección la primera vez que entran a `/notes`.

### 3.3 Capas

- Tipos: `Notebook`, `NotebookSection`, `PaperType`, `NoteCanvas`, `InkStroke`, `CanvasObject`.
- Modelos: `NotebookModel` y `NotebookSectionModel` (CRUD, reordenar, contadores); actualiza `NoteModel` para `section_id`.
- Esquemas Zod para cuaderno, sección y cambios de papel.
- Server Actions para crear, renombrar, recolorear, reordenar y eliminar cuadernos y secciones.
- Crear y eliminar página, y el autoguardado de texto y tinta, siguen directos a Supabase (alta frecuencia), como hoy.
- API REST: `/api/notebooks`, `/api/notebooks/[id]`, `/api/sections`, `/api/sections/[id]`.

### 3.4 Navegación e interfaz

- **`/notes`**: cuadrícula de cuadernos. Cada cuaderno se dibuja con un icono propio de **cuaderno argollado**: crea `components/notes/SpiralNotebookIcon.tsx` en SVG, con tapa rellena del color del cuaderno y argollas metálicas en el lomo izquierdo. Debajo, nombre, número de secciones y páginas, y fecha de última edición. Botón "Nuevo cuaderno".
- **Personalización del cuaderno:** modal con nombre, paleta de 12 colores más selector hexadecimal personalizado, papel por defecto. Menú contextual con Renombrar, Cambiar color, Eliminar (con `useConfirm` indicando cuántas secciones y páginas se borrarán).
- **`/notes/cuaderno/[notebookId]`**: pestañas de secciones arriba (cada una con su color, como OneNote), reordenables con `@dnd-kit`, con botón "+" para nueva sección y menú para renombrar, recolorear y eliminar. A la izquierda, la lista de páginas de la sección activa con título y fecha. Botón "Nueva página" que pregunta el tipo de papel (en blanco, rayado, cuadriculado, punteado) con vista previa en miniatura, preseleccionando el papel por defecto del cuaderno.
- **`/notes/[noteId]`**: el editor (Fase 4 y 5) con migas de pan "Cuaderno › Sección › Página" y un panel lateral plegable con las páginas de la misma sección.
- Conserva la búsqueda y el filtro por etiquetas, ahora sobre todos los cuadernos, mostrando a qué cuaderno y sección pertenece cada resultado.
- Actualiza los textos de la landing (`app/page.tsx` y `components/landing/mockups.tsx`): "Organización por carpetas y etiquetas" pasa a "Cuadernos, secciones y escritura con lápiz".
- Retira los textos "Carpeta", "Carpetas" e "Inbox" de la interfaz de notas.

---

## Fase 4. Lienzo mixto: texto con teclado y tinta con lápiz en la misma página

### 4.1 Dispositivos objetivo

Lápices activos en navegador mediante **Pointer Events**: S Pen de Samsung (Galaxy Tab S, serie Note, Galaxy S Ultra), Apple Pencil, Surface Pen y tabletas Wacom. No dependas de APIs propietarias. El ratón y el dedo también deben poder dibujar.

### 4.2 Arquitectura de la página

- Cada página es un lienzo de **ancho lógico fijo** (sugerencia: 960 unidades) que se escala con CSS para encajar en pantalla. Texto, tinta y objetos comparten ese sistema de coordenadas, así la tinta sigue alineada con el texto aunque cambie el tamaño de la ventana. Verifica en Chrome para Android que el cursor y la selección de texto funcionan con la escala; si fallan, propón la alternativa antes de seguir.
- **Capas, de abajo hacia arriba:** papel (fondo), resaltador, capa de texto (el editor Tiptap actual), capa de objetos (formas, gráficas), capa de tinta, capa de selección.
- La página crece en vertical sola cuando se escribe o dibuja cerca del borde inferior (`page_height`).
- El editor de tinta se carga con `next/dynamic` y `ssr: false`.

### 4.3 Papel

- Tipos: en blanco, rayado (con margen rojo opcional), cuadriculado y punteado, dibujados con SVG `pattern` o `repeating-linear-gradient` y separación configurable (`paper_spacing`).
- Color del papel: blanco, crema o gris oscuro. Por defecto el papel es claro aunque la app esté en modo oscuro (como un cuaderno real); el marco de la aplicación sí sigue el tema.
- En papel rayado, el `line-height` del texto escrito con teclado coincide con `paper_spacing`, para que las letras caigan sobre los renglones.
- El tipo de papel se cambia en cualquier momento desde la barra de herramientas.

### 4.4 Captura de tinta

- Dependencia sugerida: **`perfect-freehand`** (MIT) para convertir puntos con presión en trazos suaves. No uses tldraw (su licencia exige clave para producción) ni Excalidraw (impone su propia interfaz).
- `touch-action: none` sobre la capa de tinta mientras la herramienta de dibujo está activa.
- Usa `event.pressure`, `tiltX`, `tiltY` y `getCoalescedEvents()` para trazos fluidos; renderiza en `<canvas>` con `devicePixelRatio` para nitidez, y re-renderiza solo el trazo en curso mientras se dibuja.
- **Rechazo de palma:** ajuste "Dibujar solo con el lápiz" (activo por defecto cuando se detecta `pointerType === 'pen'`). Con él activo, el dedo desplaza y hace zoom con pellizco, y solo el lápiz dibuja.
- **Botón lateral del lápiz:** mientras se mantiene presionado (`event.buttons & 2`) o se usa el extremo borrador (`event.buttons & 32`), la herramienta pasa a borrador temporal.
- Cambio automático de modo: si el usuario toca con el lápiz estando en modo texto, la app pasa a modo dibujo (ajuste desactivable).

### 4.5 Herramientas de lápiz (paridad con OneNote)

- **Tipos de lápiz:** bolígrafo (sensible a la presión), lápiz de grafito (trazo más fino con textura y opacidad parcial), pluma caligráfica (grosor según el ángulo), marcador (grosor constante) y resaltador (semitransparente, se dibuja debajo del texto con mezcla `multiply`).
- **Grosor:** control deslizante de 0,5 a 24 px con vista previa del trazo.
- **Color:** paleta rápida de 16 colores, selector personalizado y "colores recientes".
- **Opacidad** ajustable en resaltador y lápiz.
- **Lápices favoritos:** 4 ranuras guardadas (tipo, color y grosor), como la galería de lápices de OneNote. Guárdalas en `localStorage` con `try/catch`.
- **Borrador:** por trazo completo y por área (divide el trazo en el punto de corte), con tamaño ajustable.
- **Lazo de selección:** seleccionar trazos y objetos para mover, escalar, cambiar color, duplicar o eliminar.
- **Deshacer y rehacer** (botones y Ctrl+Z / Ctrl+Y) con una pila propia para tinta y objetos.
- **Regla** opcional para trazos rectos.

### 4.6 Formato de datos y guardado

- Trazo: `{ id, tool, color, size, opacity, points: number[] }` con puntos aplanados `[x, y, presión, ...]` redondeados a 1 decimal para reducir tamaño.
- Autoguardado con espera de 1,5 s tras el último trazo, sobre `note_canvas`, con indicador "Guardando… / Guardado" reutilizando el patrón de `NoteEditor.tsx` (lectura por `ref`, nunca por closures congelados).
- Control de versión con `version`: si otra pestaña guardó antes, avisa y recarga sin perder el trabajo local.
- Si una página supera 2 MB de tinta, muestra un aviso sugiriendo dividirla.
- Funciones puras de tinta (simplificación, cajas delimitadoras, detección de impacto del borrador, división de trazos) en `lib/ink/` con tests en `lib/ink/*.test.ts`.

---

## Fase 5. Formato de texto con teclado (paridad con OneNote)

Amplía la barra del editor Tiptap con:

- **Tipo de letra:** Roboto, Arial, Georgia, Times New Roman, Verdana, Courier New y una manuscrita (Caveat, cargada con `next/font/google`).
- **Tamaño:** 8 a 72 pt, con lista desplegable y botones para aumentar o reducir.
- **Color de texto y color de resaltado**, con la misma paleta de la tinta.
- Negrita, cursiva, subrayado, tachado, subíndice, superíndice.
- Alineación izquierda, centro, derecha y justificada; interlineado.
- Encabezados H1 a H3, listas con viñetas, numeradas y de verificación (ya existen), sangría.
- Tablas (insertar, agregar y quitar filas y columnas).
- Bloques de código (ya existe), citas, enlaces, imágenes (ya existe la subida a `notes-images`).
- Borrar formato.
- Atajos de teclado estándar (Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Shift+> para agrandar).

Verifica qué extensiones ya trae `StarterKit` en la versión instalada (en Tiptap 3 incluye, entre otras, `Underline` y `Link`) para no registrarlas dos veces; hoy `NoteEditor.tsx` importa `Link` por separado y puede generar el aviso de extensión duplicada.

**Barra de herramientas unificada:** una sola barra con pestañas "Inicio" (formato de texto), "Dibujar" (lápices, borrador, lazo) e "Insertar" (formas, gráficas, imágenes, tablas), al estilo de la cinta de OneNote. En tablet, botones de al menos 44 × 44 px y barra flotante que se puede fijar arriba o abajo. Los mismos controles funcionan con ratón y teclado.

---

## Fase 6. Insertar formas y gráficas

**Formas** (con lápiz, ratón o dedo): línea, flecha, rectángulo, rectángulo redondeado, elipse, triángulo, rombo, estrella y llamada de texto. Cada forma tiene color de borde, color de relleno (o sin relleno), grosor, estilo de línea (continua, discontinua, punteada) y texto interior opcional. Se mueven, escalan y rotan con controladores.

**Conversión a forma:** si el usuario dibuja una figura y mantiene el lápiz quieto 500 ms al terminar, la app ofrece convertirla en la forma limpia más cercana (línea, rectángulo, elipse, triángulo). Ajuste desactivable.

**Gráficas:**
- **Gráfica de datos:** barras, líneas o circular, a partir de una tabla editable de hasta 12 filas, renderizada con Recharts (ya instalado). Título, colores y leyenda editables.
- **Plano cartesiano:** ejes con cuadrícula y rangos configurables, para dibujar encima.
- **Gráfica de función** `y = f(x)` (opcional, propón la dependencia antes): usa un analizador matemático seguro como `mathjs` con `compile`; nunca `eval` ni `new Function`.

Todos los objetos se guardan en `note_canvas.objects` con posición, tamaño, rotación y datos propios, y su texto se agrega a `content_text` para que la búsqueda los encuentre.

---

## Fase 7. Cierre, documentación y verificación

1. Actualiza `markdown/Claude.md` y `README.md`: nuevas tablas, migraciones 010 y 011, nuevos módulos (`lib/habits.ts`, `lib/ink/`), nuevas rutas, la regla de escritura de cada operación nueva en la tabla de la §5.5 y las limitaciones conocidas.
2. Limitaciones a documentar: la copia sin conexión guarda solo el texto de las páginas, no la tinta; el reconocimiento de escritura a mano (convertir tinta en texto) queda fuera de este alcance.
3. Revisa que `CommandPalette`, `offline.html` y los enlaces del dashboard sigan funcionando con la nueva estructura.
4. Ejecuta `npm run lint`, `npm run test` y `npm run build` sin errores ni avisos nuevos.
5. Entrégame una lista de pruebas manuales que incluya:
   - Reloj: zona horaria del sistema distinta y reloj del dispositivo desfasado.
   - Hábitos: crear uno sí/no y uno cuantitativo, marcar días, comprobar las cuatro métricas, archivar uno a mitad de mes.
   - Notas: verificar que mis carpetas actuales aparecen como cuadernos con todas sus notas.
   - Lápiz en tablet: abrir la app en la red local (`npm run dev -- -H 0.0.0.0` y la IP del equipo desde la tablet), dibujar con presión, borrar con el botón lateral, rechazo de palma, cambiar papel, insertar forma y gráfica.
   - Modo claro y oscuro en todas las pantallas nuevas.

---

## Fuera de alcance

- Reconocimiento de escritura a mano y conversión de tinta en texto.
- Colaboración en tiempo real sobre una misma página.
- Exportación de cuadernos a PDF (déjalo anotado como mejora futura).
- Cambios en el servicio SOAP y en `public/studyhub.wsdl`.
