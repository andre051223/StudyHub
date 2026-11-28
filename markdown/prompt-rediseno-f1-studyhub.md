# Prompt para Claude Code: rediseño F1 de StudyHub

> Cómo usarlo: guarda este archivo en `markdown/prompt-rediseno-f1-studyhub.md`, abre Claude Code en IntelliJ IDEA con el proyecto StudyHub, activa el modo plan (Shift+Tab hasta ver "plan mode") y escribe:
> `Lee @markdown/prompt-rediseno-f1-studyhub.md y ejecútalo por fases, empezando por la Fase 0.`

---

## Rol y contexto

Actúa como desarrollador senior full-stack y diseñador de interfaces sobre StudyHub (Next.js 16 App Router, React 19, TypeScript estricto, Tailwind v4 con `@theme` en `app/globals.css`, Supabase con RLS, Tiptap 3, Recharts 3, @dnd-kit, Zod 4, Vitest 4, lucide-react).

Vamos a aplicar una actualización grande con seis frentes: concepto visual inspirado en la Fórmula 1, barra lateral con dos estados, avatar con número de F1 y equipo favorito que cambia el color de acento, regreso de «Configuración», semana de domingo a sábado en el tracker de hábitos y ajustes en Tiempo de estudio.

**Regla principal: el rediseño no puede romper ninguna funcionalidad existente.** Notas (texto, tinta, objetos, autoguardado, modo sin conexión), Tareas (Kanban y arrastre), Agenda, Temporizador global (ventana flotante, Web Lock, guardado idempotente), Desarrollo personal, búsqueda Ctrl+K, PWA, SOAP y autenticación deben seguir funcionando igual.

Antes de escribir código, lee completo `@markdown/CLAUDE.md`. Es la referencia de arquitectura y convenciones y está fuera de la raíz, así que no se carga solo. Respeta en especial:

- La separación por capas de la §5: modelos en `lib/models/`, esquemas Zod únicos en `lib/api/schemas.ts`, Server Actions con `ActionResult`, route handlers con `getAuthContext() → parseBody() → modelo → ok() / errorResponse()`.
- La regla de escritura de la §5.5: si toca una regla de negocio va por Server Action.
- Las reglas de fechas de la §5.6: agrupar días con `localDayKey()`, nunca con `toISOString().slice(0, 10)`. Los tests corren con `TZ=America/Bogota`.
- Las métricas solo salen de `lib/stats.ts` y `lib/habits.ts`; los componentes no calculan métricas.
- UI sensible al tema: tokens de `app/globals.css`, nunca colores fijos en componentes.
- Interfaz en español con ortografía completa: tildes (también en mayúsculas), signos de apertura ¿ ¡, mayúscula solo al inicio («Trabajo profundo», no «Trabajo Profundo»).

Fecha de referencia: sábado 28/11/2026. La semana en curso empieza el domingo 22/11/2026.

---

## Reglas de trabajo

1. Trabaja por fases. Al cerrar cada fase ejecuta `npm run lint`, `npm run test` y `npm run build`, corrige lo que falle y detente para que yo revise. No avances sin mi confirmación.
2. No hagas commits. Al final de cada fase propón el mensaje de commit en español y yo lo ejecuto.
3. Las migraciones SQL se crean en `supabase/migrations/` y yo las ejecuto a mano en el SQL Editor de Supabase. Indica en cada fase qué migración debo correr y en qué orden. **Ninguna migración borra columnas, valores de enum ni datos.**
4. Antes de instalar una dependencia, dime cuál es, su versión, su licencia y para qué la necesitas. Verifica la API contra `node_modules`, no contra tu memoria.
5. Rutas URL, tablas, columnas, claves de `localStorage` y migraciones en ASCII y minúsculas (`/configuracion`, `012_profile_f1.sql`). Los componentes siguen la convención actual (`PascalCase.tsx`).
6. Escribe el carácter real en el código (á, ñ, ¿); nunca entidades HTML.
7. Si encuentras una contradicción entre este prompt y el código real, detente y pregúntame en lugar de suponer.

---

## Fase 0. Análisis y plan (sin escribir código)

1. Recorre `app/layout.tsx`, `app/(app)/layout.tsx`, `app/globals.css`, `components/shared/` (en especial `Navbar.tsx`, `ThemeToggle.tsx`, `ProfileClient.tsx`, `CommandPalette.tsx`), `app/(app)/profile/`, `app/(app)/categories/`, `components/categories/`, `components/habits/`, `lib/habits.ts`, `lib/stats.ts`, `components/agenda/AgendaClient.tsx`, `components/timer/`, `app/(app)/timer/actions.ts`, `lib/models/SessionModel.ts`, `lib/types.ts`, `lib/api/schemas.ts`, `proxy.ts`, `lib/supabase/middleware.ts`, `app/manifest.ts`, `public/studyhub.wsdl` y las migraciones 001 a 011.
2. Entrega un plan con: archivos a crear, archivos a modificar, migraciones, dependencias nuevas, riesgos y orden de ejecución. Incluye además estas cuatro listas:
   - **Verde fijo:** todas las apariciones de `#67b31f`, `#67b31f1a`, `#5a9e1b`, `#7cc934` y `rgba(103, 179, 31, …)`, clasificadas en «pasa a token de acento» o «se conserva» (ver Fase 1).
   - **Texto blanco sobre el acento:** cada `text-white` (o equivalente) que va sobre `var(--color-primary)`.
   - **Consumidores de la semana:** todo lo que usa `startOfLocalWeek()` y lo que cambia al pasar la semana a domingo (Fase 5).
   - **Pomodoro:** todo lo que depende del modo `pomodoro`, de `PomodoroSettings`, `DEFAULT_POMODORO`, `phase` y de las columnas `pomodoro_*` (Fase 6).
3. **Logos de los equipos:** valida la estrategia de la Fase 3 y entrega una tabla con equipo, fuente del logo, licencia o condición de uso y si ya está disponible.
4. **Colores de los equipos:** verifica los valores de la tabla de la Fase 3 contra los colores oficiales de la temporada 2026 (por ejemplo, los que usa formula1.com en los gráficos de equipos) y propón ajustes si alguno cambió.
5. Espera mi aprobación.

---

## Fase 1. Sistema visual F1 e infraestructura del acento

### 1.1 Concepto

StudyHub mantiene su enfoque académico y profesional; la F1 es la inspiración, no un disfraz. Buscamos la sensación de un muro de boxes o de la telemetría de una transmisión: neutros tipo fibra de carbono, tipografía técnica, contraste alto, ángulos marcados y un único color de acento por usuario. El acento se usa con moderación, igual que hoy el verde.

### 1.2 Tipografía

- Agrega **Titillium Web** con `next/font/google` en `app/layout.tsx` (variable `--font-titillium`, pesos 400, 600, 700 y 900, `subsets: ['latin']`). Es libre (SIL Open Font License); no hace falta instalar paquetes.
- Úsala en: `.heading-page`, `.heading-section`, `.text-eyebrow`, etiquetas de la barra lateral, botones primarios, cifras grandes (reloj del temporizador, reloj de Colombia, tarjetas de métricas) con `font-variant-numeric: tabular-nums`, y el número del avatar.
- `.heading-page` y `.text-eyebrow` pueden ir en mayúsculas con leve cursiva (`font-style: italic` o `skew` de hasta −8°), al estilo de los rótulos de F1. El texto largo no va en cursiva ni en mayúsculas.
- **Roboto sigue siendo la fuente del cuerpo** (`body`). **Caveat** y las fuentes del editor de páginas no cambian.

### 1.3 Paleta base (neutros de carbono)

Redefine los tokens existentes en `:root` y `html[data-theme="dark"]` de `app/globals.css`, sin renombrarlos, para que todos los componentes los hereden:

| Token | Claro | Oscuro |
|---|---|---|
| `--color-bg` | `#F4F4F6` | `#15151E` |
| `--color-surface` | `#FFFFFF` | `#1F1F27` |
| `--color-surface-soft` | `#EDEDF0` | `#282832` |
| `--color-gray-light` | `#EDEDF0` | `#282832` |
| `--color-gray-border` | `#DCDCE2` | `#34343F` |
| `--color-gray-mid` | `#6B6B78` | `#9A9AA8` |
| `--color-text` | `#15151E` | `#F2F2F5` |
| `--color-text-soft` | `#3D3D4A` | `#BDBDC8` |

Valida contraste AA (4,5:1 en texto normal) de `--color-text`, `--color-text-soft` y `--color-gray-mid` sobre `--color-bg` y `--color-surface` en ambos temas, y ajusta si alguno no cumple. Radios algo más rectos: `--radius-sm/md/lg` en `3px / 6px / 12px`.

### 1.4 Acento dinámico

El verde actual (`#67b31f`) pasa a ser el **acento por defecto**: es el que ven los usuarios sin equipo elegido y el de la landing pública. Prepara la infraestructura para que el equipo favorito lo reemplace (los datos de equipos llegan en la Fase 3):

- Tokens de acento: `--color-primary`, `--color-primary-dark`, `--color-primary-light` (ya existen), y nuevos `--color-primary-soft` (fondo tenue, equivalente al actual `#67b31f1a`, calculado con `color-mix(in srgb, var(--color-primary) 10%, transparent)`) y `--color-on-primary` (color del texto o icono sobre el acento: blanco o `#15151E`, el que dé mayor contraste).
- `--shadow-card-hover` debe derivar del acento con `color-mix`, no de `rgba(103, 179, 31, …)`.
- Sustituye el verde fijo en componentes por los tokens. **Se conservan fijos** los colores que son una opción del usuario y no la marca: paletas de `ColorPicker`, colores de hábitos (`habitIcons.ts`), colores de tinta (`lib/ink/tools.ts`), objetos y papel de las páginas, colores por defecto de categorías, tests, iconos PWA, `manifest.ts`, capturas, `public/offline.html` y la landing (`app/page.tsx`, `components/landing/`).
- Cambia cada `text-white` que va sobre el acento por `text-[var(--color-on-primary)]`: con equipos como Haas o Mercedes el blanco no se lee.
- `MiniTimer` se dibuja en una ventana de Document Picture-in-Picture que no hereda las variables de `<html>`: pásale el acento resuelto (por ejemplo, `getComputedStyle(document.documentElement)`) o copia las variables al documento de la ventana.

### 1.5 Detalles de estilo F1

- Elemento activo de la barra lateral y pestañas activas: franja vertical de 3 px en el acento, con el borde superior en ángulo.
- Encabezados de página: una línea fina de acento debajo del título, con terminación en ángulo (pseudo-elemento, no imágenes).
- Un patrón de «piano» de pista (franjas alternas acento y neutro) solo como detalle mínimo, por ejemplo en el borde superior de la tarjeta principal del temporizador. No lo repitas en cada tarjeta.
- Bandera a cuadros solo en estados vacíos o de logro (racha, meta cumplida), con discreción.
- Transiciones rápidas (150 a 200 ms) y `prefers-reduced-motion` respetado.

### 1.6 Iconos

Sigue con **lucide-react**. Unifica `strokeWidth={2.25}` en navegación y botones. Revisa los iconos de navegación para que sigan la línea F1 sin perder significado; propón la tabla en la Fase 0 (por ejemplo: `Gauge` para el inicio, `Flag` en el logo de StudyHub, `Timer` para Tiempo de estudio, `Settings` para Configuración). No agregues otra librería de iconos.

---

## Fase 2. Barra lateral izquierda con dos estados

Sustituye la barra superior (`components/shared/Navbar.tsx`, `fixed top-0 h-[68px]`) por una barra lateral fija a la izquierda. Puedes crear `components/shared/Sidebar.tsx` y retirar `Navbar.tsx`, o transformar el existente; justifica la elección en el plan.

**Estados:**

- **Contraída** (72 px de ancho): solo iconos, sin texto. Cada enlace conserva `aria-label` y `title` con su nombre, y muestra un tooltip al pasar el cursor o al recibir foco.
- **Normal** (248 px): iconos con su nombre.
- Botón para alternar (`PanelLeftClose` / `PanelLeftOpen`) con `aria-expanded` y `aria-controls`.

**Persistencia sin parpadeo:**

- Guarda el estado en `localStorage` con la clave `studyhub_sidebar` (`'collapsed' | 'expanded'`, por defecto `'expanded'`).
- Amplía el `themeInitScript` de `app/layout.tsx` para que fije `data-sidebar` en `<html>` antes del primer render, igual que hoy hace con el tema. Define `--sidebar-width` en CSS según ese atributo.
- El componente inicia con el mismo valor en servidor y cliente y se sincroniza en un efecto, siguiendo el patrón de `ThemeToggle.tsx`, para no romper la hidratación.

**Contenido, de arriba abajo:**

1. Logo de StudyHub (enlace a `/dashboard`); en estado contraído solo el isotipo.
2. Los cinco enlaces actuales de `NAV_LINKS`, en el mismo orden y con las mismas rutas.
3. Al pie: `ThemeToggle`, y el bloque del usuario con su avatar (Fase 3) y nombre, que abre un menú con «Perfil», «Configuración» (Fase 4) y «Cerrar sesión» (mantén la lógica actual de `handleLogout`, incluido `clearOfflineNotes()`).

**Diseño responsive:**

- Desde `md`: barra fija y el contenido se desplaza con `padding-left: var(--sidebar-width)` y transición suave.
- Bajo `md`: barra superior compacta con logo, `ThemeToggle` y botón de menú que abre la barra como panel deslizable desde la izquierda, con fondo oscurecido, cierre con Esc, clic fuera o al navegar, y foco atrapado mientras está abierto.

**Ajustes que dependen de la altura de la barra actual** (no deben quedar referencias a 68 px):

- `app/(app)/layout.tsx`: retira `pt-[68px]`.
- `app/(app)/tasks/page.tsx`: `h-[calc(100vh-68px)]`.
- `components/notes/NoteEditor.tsx`: `h-[calc(100dvh-68px)]`. Comprueba que la hoja de la página siga escalando bien, que la tinta no se descoloque al contraer o expandir la barra (el ancho cambia y `NotePage` debe reescalar) y que se mantenga `min-w-0` en la cadena flex.
- `TimerIndicator` (abajo a la izquierda): desplázalo con `--sidebar-width` para que no quede debajo de la barra.
- Revisa popovers, modales y el Kanban en ambos estados.

---

## Fase 3. Perfil: número de piloto y equipo favorito

### 3.1 Datos

Migración `supabase/migrations/012_profile_f1.sql`:

- `profiles.racing_number smallint null`, `CHECK (racing_number BETWEEN 1 AND 99)`.
- `profiles.favorite_team text null`, `CHECK` con la lista de los 11 slugs de la tabla de abajo.
- Sin cambios en las políticas RLS existentes de `profiles` más allá de verificar que el `UPDATE` propio cubra las columnas nuevas.

Actualiza `Profile` en `lib/types.ts`, amplía `updateProfileSchema` en `lib/api/schemas.ts` (ambos campos opcionales y anulables) y `updateProfileAction` en `app/(app)/profile/actions.ts`. Conserva `revalidatePath('/', 'layout')`, porque la barra lateral muestra el avatar.

### 3.2 Fuente única de equipos

Crea `lib/f1/teams.ts` con el arreglo `F1_TEAMS` (temporada 2026, 11 equipos) y el tipo `F1TeamSlug`. Cada equipo define: `slug`, `name`, `accent`, `accentDark`, `accentLight`, `onAccent`, una variante del acento para modo oscuro si el original no contrasta y la referencia a su logo. Valores de partida (verifícalos en la Fase 0):

| slug | Equipo | Acento de partida | Logo |
|---|---|---|---|
| `mclaren` | McLaren | `#FF8000` (papaya) | `simple-icons` (`siMclaren`) |
| `ferrari` | Ferrari | `#E8002D` (rojo) | `simple-icons` (`siFerrari`) |
| `red-bull` | Red Bull Racing | `#3671C6` (azul) | `simple-icons` (`siRedbull`) |
| `mercedes` | Mercedes | `#27F4D2` (turquesa) | archivo oficial |
| `aston-martin` | Aston Martin | `#229971` (verde) | `simple-icons` (`siAstonmartin`) |
| `alpine` | Alpine | `#0093CC` (azul) | archivo oficial |
| `williams` | Williams | `#64C4FF` (azul claro) | archivo oficial |
| `racing-bulls` | Racing Bulls | `#6692FF` (azul) | archivo oficial |
| `haas` | Haas | `#B6BABD` (gris) | archivo oficial |
| `audi` | Audi | verificar color 2026 | `simple-icons` (`siAudi`) |
| `cadillac` | Cadillac | verificar color 2026 | `simple-icons` (`siCadillac`) |

Reglas del acento:

- `onAccent` se calcula por contraste (blanco o `#15151E`); no lo decidas a ojo.
- En modo oscuro, si el acento no llega a 3:1 contra `--color-surface` (caso probable de Cadillac), usa su variante clara.
- Si dos equipos quedan casi idénticos (por ejemplo, el rojo de Audi y el de Ferrari), avísame en la Fase 0.

Crea `lib/f1/teams.test.ts` que compruebe: 11 equipos, slugs únicos e iguales a los del `CHECK` de la migración, colores hex válidos y contraste de `onAccent` sobre `accent` de al menos 4,5:1.

### 3.3 Logos oficiales de los equipos

No uses emblemas genéricos ni dibujos propios: cada equipo lleva su escudo o logo oficial. Hice esta validación de paquetes:

- No existe un paquete npm que incluya los logos de los 11 equipos de F1.
- **`simple-icons`** (versión 16.38.1, publicada el 22/11/2026; los SVG del proyecto se distribuyen bajo CC0, pero cada logo sigue siendo marca registrada de su dueño, ver su `DISCLAIMER.md`) incluye 6 de las marcas: `siFerrari`, `siMclaren`, `siRedbull`, `siAstonmartin`, `siAudi` y `siCadillac`, además de `siF1`. Son SVG de un solo color (trazo `path` y `hex`), importables de forma individual: `import { siFerrari } from 'simple-icons'`, sin cargar el paquete completo.
- **Faltan** Mercedes, Alpine, Williams, Racing Bulls y Haas.

Estrategia:

1. Pídeme aprobación para instalar `simple-icons` (indica versión y licencia) y úsalo para los 6 equipos disponibles. Verifica en la Fase 0 que esos SVG correspondan al logo que usa el equipo en F1 (por ejemplo, el de Red Bull es el de la marca, el de Aston Martin son las alas). Si alguno no es el que usa la escudería, trátalo como faltante.
2. Para los faltantes, busca el SVG oficial (kit de prensa del equipo o su ficha en Wikimedia Commons) y guárdalo en `public/teams/<slug>.svg`. Si no puedes descargarlo, detente y dime qué archivo debo colocar y dónde.
3. Registra en `public/teams/FUENTES.md` el origen y la condición de uso de cada logo, y deja escrito que son marcas registradas de sus dueños, usadas en un proyecto personal sin fines comerciales.
4. Crea `components/f1/TeamLogo.tsx` que pinte el logo de cualquier equipo con la misma API (`slug`, `size`, `variant: 'color' | 'mono'`), venga de `simple-icons` o de `public/teams/`. Los logos con más de un color se conservan tal cual; los monocromáticos se pintan con el acento del equipo o con `onAccent` sobre un fondo del acento.
5. La Fase 3 no se cierra hasta que existan los 11 logos.

### 3.4 Aplicación del acento del equipo

- Crea `components/f1/TeamThemeSync.tsx` (cliente), montado en `app/(app)/layout.tsx`, que reciba `favorite_team` del perfil (amplía el `select` del layout), escriba en `<html>` las variables de acento del equipo y guarde el slug en `localStorage` (`studyhub_team`).
- Amplía el `themeInitScript` para leer `studyhub_team` y aplicar el acento antes del primer render. Genera el mapa de colores que usa el script a partir de `F1_TEAMS`, no lo copies a mano.
- Sin equipo elegido, el acento es el verde por defecto. Al cerrar sesión, borra `studyhub_team` para que la pantalla de inicio de sesión vuelva al verde.
- Al cambiar de equipo en el perfil, el acento cambia al instante, sin recargar la página.

### 3.5 Pantalla de perfil

Rediseña `ProfileClient.tsx` manteniendo el formulario actual (nombre y correo):

- **Número de piloto:** selector en cuadrícula del 1 al 99, accesible con teclado (`role="radiogroup"`, flechas para moverse), con el número elegido resaltado en el acento. Opción «Sin número».
- **Equipo favorito:** tarjetas con el logo (`TeamLogo`) y el nombre de los 11 equipos; la elegida lleva borde y fondo con el acento del equipo. Opción «Sin equipo».
- **Vista previa en vivo** del avatar y del acento antes de guardar.
- **Avatar:** crea `components/f1/RacingAvatar.tsx`, que muestra el número en Titillium Web 900 cursiva sobre el acento (con `onAccent`) y, si hay equipo, su logo pequeño. Sin número, conserva las iniciales actuales. Úsalo en la barra lateral, su menú y el perfil.

---

## Fase 4. Configuración

Hoy el menú de usuario muestra «Categorías» (icono `Settings`, ruta `/categories`). Vuelve a llamarse **«Configuración»**:

- Nueva ruta `app/(app)/configuracion/page.tsx` (Server Component) con su `*Client.tsx`. Agrégala al `matcher` de `proxy.ts`, a `isProtectedRoute` de `lib/supabase/middleware.ts` y a `CommandPalette` («Ir a Configuración»).
- `/categories` redirige a `/configuracion#categorias` (con `redirects` en `next.config.ts` o `redirect()` en la página) para no romper enlaces guardados. `app/(app)/categories/actions.ts` y `components/categories/` se reutilizan sin cambios de lógica; si mueves archivos, actualiza todas las importaciones.

Secciones de la pantalla, cada una con su encabezado y ancla:

1. **Apariencia:** tema claro u oscuro (usa la misma lógica y la misma clave `studyhub_theme` de `ThemeToggle`) y estado de la barra lateral (contraída o normal, misma clave `studyhub_sidebar`). Ambos controles y sus equivalentes en la barra deben quedar sincronizados.
2. **Categorías:** el CRUD actual, idéntico en comportamiento.
3. **Metas de estudio:** metas diaria y semanal (`daily_goal_minutes`, `weekly_goal_minutes`) con la misma validación y la misma Server Action que usa hoy `StudyGoals`. Extrae el formulario a un componente reutilizable; en `/timer` sigue visible el progreso de las metas.
4. **Sonido:** activar o desactivar el sonido al terminar una sesión (`localStorage`, clave `studyhub_sound`, activado por defecto). `TimerProvider` lo consulta antes de reproducir `bell.wav`. La notificación del navegador no cambia.

Accesos a Perfil y Configuración también en la barra lateral (menú de usuario) y en el panel móvil.

---

## Fase 5. Desarrollo personal: semana de domingo a sábado

### 5.1 Semana en toda la app

La semana pasa a ir **de domingo a sábado** en toda la aplicación, para que las métricas, la agenda y el tracker coincidan.

- Cambia `startOfLocalWeek()` en `lib/stats.ts` (fuente única) para que empiece en domingo. Renombra variables como `monday`, `firstMonday` o `currentMonday` a `weekStart`.
- Revisa todos los consumidores de la lista de la Fase 0: `weekRange()` y `chartSeries()` de `lib/habits.ts`, el mapa de calor anual de hábitos, `StudyHeatmap`, las estadísticas semanales del temporizador, la meta semanal y `AgendaClient`.
- Actualiza los tests que esperaban lunes (`lib/stats.test.ts`, `lib/habits.test.ts`) y agrega uno explícito: con `now = 28/11/2026` la semana va del 22/11/2026 al 28/11/2026.
- En `HabitFormModal`, los días programados se muestran en el orden D L M M J V S (los valores 0 a 6 de `schedule_days` no cambian; 0 ya es domingo).
- Actualiza el §5.7 de `markdown/CLAUDE.md` («semana de domingo a sábado»).

### 5.2 Tracker: primera columna en el domingo de la semana

Hoy `HabitTracker` abre el mes en el día 1. Al entrar en `/desarrollo-personal`, **la primera columna visible justo después de «Hábito» debe ser el domingo de la semana en curso.** Ejemplo: el 28/11/2026 se ve primero el domingo 22 de noviembre.

Lógica pura en `lib/habits.ts`, con tests:

- Crea `trackerDays(year, month, now)`, que devuelve los días de la cuadrícula y `anchorKey` (clave del domingo de la semana en curso, solo cuando el mes visible es el actual).
- Si ese domingo cae en el mes anterior, antepón los días desde ese domingo hasta el fin del mes anterior. Ejemplo: el 01/12/2026 (martes), la cuadrícula muestra el 29/11 y el 30/11 antes del 1 de diciembre, y la primera columna visible es el domingo 29/11.
- En los demás meses (navegando con las flechas), la cuadrícula empieza en el día 1, como hoy.

Casos de prueba mínimos:

| `now` | Días antepuestos | `anchorKey` |
|---|---|---|
| 28/11/2026 (sábado) | ninguno | 22/11/2026 |
| 01/12/2026 (martes) | 29/11 y 30/11 | 29/11/2026 |
| 06/12/2026 (domingo) | ninguno | 06/12/2026 |
| 02/11/2026 (lunes) | ninguno | 01/11/2026 |

Comportamiento en `HabitTracker` y `HabitsClient`:

- Al montar, y al volver al mes actual con «Hoy» (`setMonthOffset(0)`), desplaza el contenedor con `overflow-auto` para que la columna `anchorKey` quede pegada a la columna fija «Hábito» (`scrollLeft = offsetLeft de la columna ancla − ancho de la columna fija`). Sin animación en la carga inicial.
- Los días anteriores siguen accesibles desplazándose a la izquierda.
- Los días antepuestos del mes anterior son celdas normales: se marcan, guardan su registro con su fecha real y respetan `floorKey`, `isEvaluableDay` y los bloqueos. Distínguelos con la inicial del mes o un tono más suave en el encabezado.
- La columna «Mes» y su porcentaje siguen calculando solo el mes visible (`monthRange`); la fila «Cumplimiento diario» muestra también los días antepuestos.
- La navegación con teclado (roving tabindex) incluye los días antepuestos y la celda activa inicial sigue siendo la de hoy. Actualiza `aria-label` de la tabla si incluye días de dos meses.

---

## Fase 6. Tiempo de estudio: retiro del Pomodoro y «Trabajo profundo»

### 6.1 Retiro del modo Pomodoro

- Quita «Pomodoro» del selector de modos de `TimerClient` (`MODE_LABELS` y el arreglo de modos), junto con su panel, el anillo de fases, las decisiones de descanso de `TimerIndicator` y `MiniTimer`, la lógica de fases de `TimerProvider` y los ajustes del ciclo en `StudyGoals`.
- Quita `initialPomodoro` de `app/(app)/layout.tsx` y deja de leer las columnas `pomodoro_*` del perfil.
- **No borres datos ni esquema:** el valor `pomodoro` se queda en el enum `study_mode` y en el tipo `StudyMode`, y las columnas `pomodoro_*` se quedan en `profiles`. El historial (`SessionHistory`), las estadísticas, el mapa de calor y SOAP siguen mostrando y contando las sesiones antiguas de Pomodoro con la etiqueta «Pomodoro».
- `createSessionAction` y `SessionModel.create` rechazan sesiones nuevas con modo `pomodoro`; editar o eliminar una sesión antigua de Pomodoro sigue funcionando.
- **Estado guardado:** si el `TimerState` de `localStorage` (`studyhub_timer_state`) trae `mode: 'pomodoro'` o una fase de descanso, normalízalo al cargar. Si había un bloque de foco en curso, guárdalo como sesión antes de normalizar (es tiempo estudiado); después deja el reloj en «Trabajo profundo» detenido.

### 6.2 «Temporizador» pasa a «Trabajo profundo»

- El modo `simple` conserva su valor interno (no cambies el enum ni los datos); solo cambia la etiqueta visible a **«Trabajo profundo»** en `TimerClient`, `SessionHistory`, `TimerIndicator`, `MiniTimer`, la paleta de comandos, el manifest y cualquier texto de ayuda.
- Duración: mínimo 10 min, paso de 5 min, **máximo 45 min**. Define `MAX_DEEP_WORK_MINUTES = 45` en `lib/models/SessionModel.ts` y úsalo en el slider (que hoy toma `MIN_TIMER_MINUTES` y `MAX_TIMER_MINUTES`), en el anillo de progreso (proporción sobre 45) y en la validación de creación.
- Si el `TimerState` guardado trae una duración mayor a 45, ajústala a 45.
- **Sesiones antiguas:** las sesiones `simple` de más de 45 minutos ya guardadas siguen siendo válidas. Editarlas en `SessionForm` no debe fallar por el nuevo máximo: la validación de edición conserva el rango anterior (10 a 120) para sesiones existentes. Implementa esa diferencia en `PLANNED_RANGE` / `validatePlanned()` con un criterio explícito y comentado.
- El `CHECK` de la base (1 a 1440) no cambia; no hace falta migración.
- Agrega tests del modelo: crear `simple` con 45 pasa y con 50 falla; editar una sesión existente de 60 pasa; crear `pomodoro` falla.
- El cronómetro (`stopwatch`) y el alta manual (`manual`) no cambian.

---

## Fase 7. Verificación final y documentación

Recorre la app en claro y oscuro, con la barra contraída y expandida, sin equipo y con al menos Ferrari, Red Bull, McLaren, Haas y Cadillac, y confirma:

- [ ] Notas: crear cuaderno, sección y página; escribir, dibujar con tinta, insertar forma y gráfica; el autoguardado y el modo sin conexión funcionan; la tinta no se descoloca al contraer o expandir la barra.
- [ ] Tareas: crear, editar, arrastrar entre cuadrantes y completar.
- [ ] Agenda: la semana va de domingo a sábado.
- [ ] Tiempo de estudio: «Trabajo profundo» de 10 a 45 min, cronómetro, alta manual, ventana flotante y reloj global al navegar; el historial muestra las sesiones antiguas de Pomodoro.
- [ ] Desarrollo personal: el 28/11/2026 la primera columna es el domingo 22/11; con una fecha simulada del 01/12/2026 aparecen el 29/11 y el 30/11.
- [ ] Perfil: número y equipo se guardan y el acento cambia sin recargar y sin parpadeo al refrescar.
- [ ] Configuración: tema, barra, categorías, metas y sonido; `/categories` redirige.
- [ ] Ctrl+K, PWA instalable, inicio y cierre de sesión, landing con el verde por defecto.
- [ ] Contraste AA del texto y foco visible en todos los controles nuevos.

Documentación:

- Actualiza `markdown/CLAUDE.md`: §1 (modos de estudio), §3 (paleta de carbono, Titillium Web, acento dinámico y sus tokens), §4 (carpetas `lib/f1/`, `components/f1/`, `public/teams/`, ruta `/configuracion`), §5.7 (semana de domingo a sábado), §6.1 (columnas nuevas de `profiles`), §6.2 (Pomodoro retirado y conservado solo como histórico, máximo de 45 min), §8.3, §8.4 (Configuración), §8.6 (perfil) y §12 (claves de `localStorage`: `studyhub_theme`, `studyhub_sidebar`, `studyhub_team`, `studyhub_sound`, `studyhub_timer_state`).
- Actualiza `README.md` donde mencione Pomodoro, «Temporizador» o la barra superior.
- Entrega un resumen final con los archivos tocados, la migración a ejecutar y cualquier pendiente.
