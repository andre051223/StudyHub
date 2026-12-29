# StudyHub — Documento de contexto para Claude Code

> **Propósito de este archivo.** Este no es un brief inicial: es la referencia de contexto
> de la aplicación **tal como está construida hoy**. Su objetivo es que Claude Code pueda
> entender la arquitectura, el modelo de datos y las convenciones del proyecto **antes de
> realizar cualquier actualización futura**, sin tener que redescubrir todo desde cero.
>
> Mantener este documento sincronizado con el código cuando se hagan cambios estructurales
> (nuevas tablas, nuevos módulos, cambios de stack).

StudyHub es un producto profesional (no un ejercicio académico). Cualquier referencia a un
contexto universitario debe considerarse obsoleta y no forma parte del proyecto.

---

## 1. Qué es StudyHub

Aplicación web full-stack para estudiantes y autodidactas que **centraliza las herramientas
del flujo de estudio diario** en una sola experiencia:

1. **Notas** — cuadernos al estilo OneNote (Cuaderno → Sección → Página). Cada página es un
   lienzo mixto: texto con teclado (Tiptap, formato completo), tinta con lápiz (S Pen, Apple
   Pencil, Surface Pen, Wacom, ratón o dedo), formas y gráficas, sobre papel en blanco,
   rayado, cuadriculado o punteado.
2. **Tareas** — gestión por prioridad con la matriz de Eisenhower (Kanban de 4 cuadrantes).
3. **Tiempo de estudio** — sesiones de estudio en tres modos: **Trabajo profundo** (cuenta
   regresiva de 10 a 45 min), **cronómetro** y **Pomodoro** (bloques de foco y descansos
   configurables), más el **registro manual**, con historial, estadísticas y metas (ver §6.2).
4. **Desarrollo personal** — tracker de hábitos (sí/no o con meta numérica) con métricas
   diaria, semanal, mensual y anual, rachas y mapa de calor.

El producto se apoya en un **dashboard** de resumen (con la hora exacta de Colombia),
**categorías/materias** compartidas entre tareas y sesiones, una **agenda** de fechas límite,
**modo claro/oscuro**, **Configuración** (apariencia, categorías, metas, Pomodoro, sonido y pausa activa),
un **perfil** y capacidades **PWA** (instalable, service worker, lectura sin conexión).

La app está en español y tiene un enfoque académico-profesional: interfaz sobria, neutros
claros u oscuros y un único color de marca, el verde `#67b31f` (§3).

---

## 2. Stack técnico (versiones reales)

| Capa | Tecnología | Notas |
|------|------------|-------|
| Framework | **Next.js 16** (App Router) | ver `package.json` (`next@16.2.4`) |
| Runtime React | **React 19** | Server Components por defecto |
| Lenguaje | **TypeScript 5** | modo estricto |
| Estilos | **Tailwind CSS v4** | configuración vía `@theme` en `globals.css` (no hay `tailwind.config.ts`) |
| Base de datos | **Supabase (Postgres)** | RLS en todas las tablas |
| Auth | **Supabase Auth** (email + password) | `@supabase/ssr` (no usar `auth-helpers`) |
| Cliente DB | `@supabase/supabase-js` + `@supabase/ssr` | |
| Editor rich text | **Tiptap 3** (3.22.4) | StarterKit (ya trae Heading, Link, Underline, Strike, listas y deshacer: **no registrarlos aparte**), CodeBlockLowlight, Image, TaskList/TaskItem, text-style (TextStyle, FontFamily, FontSize, Color), Highlight, TextAlign, Subscript, Superscript, TableKit, y tres extensiones propias (ver §5.8) |
| Resaltado de código | `lowlight` | usado por CodeBlockLowlight |
| Tinta | **perfect-freehand** (MIT) | trazos con presión; la pluma caligráfica es propia (`lib/ink/calligraphy.ts`) |
| Expresiones y = f(x) | analizador propio (`lib/math/expression.ts`) | sin `eval` ni dependencia; ver §5.8 |
| Gráficas | **Recharts 3** | estadísticas del timer, hábitos y gráficas de datos de las páginas |
| Drag & drop | **@dnd-kit** (core, sortable, utilities) | Kanban, orden de hábitos, cuadernos y secciones |
| Iconos | **lucide-react** | `strokeWidth={2.25}` en navegación y botones; no añadir otra librería de iconos |
| Tipografía | `next/font/google`: **Roboto** (toda la interfaz), **Caveat** (páginas) | sin paquetes; ver §3 |
| Validación | **Zod 4** | inputs y route handlers |
| Formularios | **react-hook-form 7** + `@hookform/resolvers` | |
| Fechas | **date-fns 4** | |
| Toasts | **sonner** | `<Toaster>` montado en el layout raíz |
| SOAP | **node-soap** | servicio SOAP de solo lectura (ver §6.3) |
| Utilidades CSS | `clsx` + `tailwind-merge` | helper `cn()` en `lib/utils.ts` |
| Tests | **Vitest 4** | `vitest.config.mts`; cubre `lib/**/*.test.ts` y resuelve el alias `@/` igual que `tsconfig.json` |

**Scripts** (`package.json`):

```
npm run dev         # next dev
npm run build       # next build
npm run start       # next start
npm run lint        # eslint
npm run test        # vitest run
npm run test:watch  # vitest
```

> Los tests corren con `TZ=America/Bogota` fijado en `vitest.config.mts`. Es
> deliberado: una zona con offset negativo es la que destapa los errores de
> agrupar días en UTC (ver §5.6).

---

## 3. Sistema visual y temas

Los tokens de diseño viven en `app/globals.css` (Tailwind v4 usa `@theme`, **no** un archivo
`tailwind.config.ts`). Hay dos temas conmutables mediante el atributo `data-theme` en `<html>`.

- **Conmutación de tema:** `data-theme="light" | "dark"` sobre `<html>`. La preferencia se
  guarda en `localStorage` bajo la clave `studyhub_theme`. Un script inline en
  `app/layout.tsx` (`themeInitScript`) aplica el tema **antes del primer render** para evitar
  el flash de tema incorrecto (FOUC). El componente `components/shared/ThemeToggle.tsx`
  alterna el valor.
- **Variante Tailwind `dark:`** está ligada a `[data-theme="dark"]` vía
  `@custom-variant dark (...)`, **no** a `prefers-color-scheme`.

**Paleta** (`:root` claro → `html[data-theme="dark"]`):

```css
--color-bg:           #f8f9fa;  /* → #11151c */  /* fondo de página */
--color-surface:      #ffffff;  /* → #1a1f29 */  /* tarjetas */
--color-surface-soft: #f8f9fa;  /* → #232a36 */
--color-gray-light:   #f8f9fa;  /* → #1e2532 */
--color-gray-border:  #e2e8f0;  /* → #2d3543 */
--color-gray-mid:     #6c757d;  /* → #9aa3b2 */
--color-text:         #1a1a1a;  /* → #e8eaed */
--color-text-soft:    #444444;  /* → #b4b9c2 */
--radius-sm/md/lg:    4px / 8px / 16px;
```

**Color de marca.** `--color-primary` es el verde `#67b31f` en los dos temas, con
`--color-primary-dark` (`#5a9e1b`), `--color-primary-light` (`#7cc934`),
`--color-primary-soft` (10 % sobre transparente, para fondos tenues) y
`--color-on-primary` (`#ffffff`, texto o icono **sobre** el verde). Usar siempre
`text-[var(--color-on-primary)]` sobre el acento en lugar de `text-white`.

- **Ventana flotante:** `MiniTimer` vive en otro documento (Document Picture-in-Picture) que no
  hereda las variables de `<html>`. `TimerProvider` copia las variables resueltas (`PIP_VARS`,
  `syncPipStyles`) y las vuelve a copiar con un `MutationObserver` cuando cambia `data-theme`.
- **Colores que NO son el acento** y se quedan fijos porque son una elección del usuario o un
  dato: paletas de `ColorPicker`, colores de hábitos (`habitIcons.ts`), de tinta
  (`lib/ink/tools.ts`), de gráficas y objetos de las páginas, papel, color por defecto de
  categorías y cuadernos, iconos PWA, `manifest.ts`, capturas y `public/offline.html`.

**Tipografía** (`next/font/google`, sin paquetes):
- **Roboto** (`--font-roboto`, 300/400/500/700): toda la interfaz. Cuatro niveles en
  `globals.css`: `.heading-page`, `.heading-section`, `.text-eyebrow` y `.text-meta`, más
  `.figure-display` (negrita con `tabular-nums`) para las cifras grandes: reloj de Tiempo de
  estudio, reloj de Colombia y tarjetas de métricas.
- **Caveat** (`--font-caveat`, sin precarga) y las fuentes del editor: solo en las páginas.

**Barra lateral** (`components/shared/Sidebar.tsx`, sustituye a la antigua `Navbar` superior):
- Desde `md`, fija a la izquierda con dos estados: normal (248 px, icono y nombre) y contraída
  (72 px, solo iconos con `aria-label`, `title` y tooltip `.sidebar-tip` al pasar el cursor o con
  foco). El estado vive en `data-sidebar` de `<html>` (clave `studyhub_sidebar`), lo fija
  `themeInitScript` antes del primer render y el CSS decide anchos y textos: React renderiza lo
  mismo en servidor y cliente.
- `--sidebar-width` (0 bajo `md`, 248 o 72 px desde `md`) y `--app-topbar-h` (56 px bajo `md`,
  0 desde `md`) desplazan el contenido (`app/(app)/layout.tsx`), el Kanban, la página de notas y
  `TimerIndicator`. **No volver a usar alturas fijas de barra** (antes `68px`).
- Bajo `md`: barra superior compacta con logo, `ThemeToggle` y botón de menú que abre un panel
  deslizable (Esc, clic fuera o navegar lo cierran; foco atrapado mientras está abierto).
- Al pie: tema, contraer/expandir y el menú de usuario (avatar de iniciales `UserAvatar`,
  «Perfil», «Configuración», «Cerrar sesión»).

**Preferencias de interfaz** (`hooks/useHtmlPreference.ts`): tema y barra lateral se leen y
escriben con `useTheme()` / `useSidebarState()`. La fuente de verdad es el atributo de `<html>`;
`useSyncExternalStore` con snapshot de servidor fijo evita desajustes de hidratación, y un
evento propio más `storage` sincronizan todos los controles (barra, panel móvil, Configuración)
y las pestañas. El sonido y la pausa activa usan el mismo patrón en
`hooks/useSoundPreference.ts` y `hooks/useActiveBreakPreference.ts`.

**Reglas de estilo importantes al escribir UI nueva:**
- Usar las variables de superficie (`var(--color-surface)`, `var(--color-bg)`,
  `var(--color-text)`, …) y de acento (`--color-primary`, `--color-on-primary`,
  `--color-primary-soft`) en lugar de colores fijos, para que el modo oscuro funcione solo.
- `color-scheme` se ajusta por tema para que controles nativos (`<select>`, date pickers,
  scrollbar, autofill) se pinten con el esquema correcto.
- El **papel de las páginas no sigue el tema**: es claro por defecto aunque la app esté en
  oscuro, como un cuaderno real (puede elegirse blanco, crema o gris oscuro). El texto, la
  tinta y los ejes de las gráficas toman el color del papel (`PAPER_PALETTE` en
  `components/notes/paper.ts`), no `--color-text`. El marco de la aplicación sí sigue el tema.
- Espaciado generoso, radios suaves, sombras sutiles, hover con `translateY` leve.
- El acento es el color de acción; usarlo con moderación, no saturar la interfaz.
- Estilos del editor Tiptap (`.ProseMirror …`) viven también en `globals.css`.

---

## 4. Estructura de carpetas (real)

```
StudyHub/
├── app/
│   ├── (auth)/                       # Rutas públicas de autenticación
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   ├── forgot-password/page.tsx
│   │   └── reset-password/page.tsx
│   ├── (app)/                        # Rutas protegidas (requieren sesión)
│   │   ├── layout.tsx                # Verifica sesión (redirect a /login) + Sidebar,
│   │   │                             # ConfirmProvider, paleta Ctrl+K, aviso de instalación,
│   │   │                             # TimerProvider (con los ajustes del Pomodoro del
│   │   │                             # perfil) + TimerIndicator (reloj global)
│   │   ├── actions.ts                # Server Action de búsqueda global (Ctrl+K)
│   │   ├── dashboard/page.tsx        # Resumen del día: metas, racha, qué vence hoy
│   │   ├── agenda/page.tsx           # Fechas límite, semana a semana
│   │   ├── tasks/actions.ts          # Server Actions de tareas y subtareas
│   │   ├── timer/actions.ts          # Server Actions de sesiones, metas y Pomodoro
│   │   ├── profile/actions.ts        # Server Action de perfil
│   │   ├── desarrollo-personal/
│   │   │   ├── page.tsx              # Tracker de hábitos (carga inicial)
│   │   │   └── actions.ts            # Server Actions de hábitos
│   │   ├── notes/
│   │   │   ├── page.tsx              # Cuadrícula de cuadernos + búsqueda y tags
│   │   │   ├── actions.ts            # Server Actions de cuadernos, secciones y mover página
│   │   │   ├── cuaderno/[notebookId]/page.tsx  # Pestañas de secciones + lista de páginas
│   │   │   └── [noteId]/page.tsx     # Página: texto + tinta + objetos (cinta tipo OneNote)
│   │   ├── tasks/page.tsx            # Kanban Eisenhower
│   │   ├── timer/page.tsx            # Tiempo de estudio: reloj + historial + stats + metas
│   │   ├── configuracion/page.tsx    # Configuración: apariencia, categorías, metas, Pomodoro y sonido
│   │   ├── categories/
│   │   │   ├── page.tsx              # Solo redirige a /configuracion#categorias
│   │   │   └── actions.ts            # Server Actions de categorías (las usa Configuración)
│   │   └── profile/page.tsx          # Perfil: nombre y correo
│   ├── api/                          # Route handlers (REST + SOAP)
│   │   ├── categories/route.ts       ·  categories/[id]/route.ts
│   │   ├── tasks/route.ts            ·  tasks/[id]/route.ts
│   │   ├── notes/route.ts            ·  notes/[id]/route.ts
│   │   ├── notebooks/route.ts        ·  notebooks/[id]/route.ts
│   │   ├── sections/route.ts         ·  sections/[id]/route.ts   (?notebook_id=)
│   │   ├── habits/route.ts           ·  habits/[id]/route.ts
│   │   ├── folders/route.ts          ·  folders/[id]/route.ts    # OBSOLETA (ver §6.1)
│   │   ├── sessions/route.ts         ·  sessions/[id]/route.ts
│   │   ├── time/route.ts             # Hora del servidor (reloj de Colombia), no-store
│   │   └── soap/route.ts             # Endpoint SOAP (GET=WSDL, POST=operación)
│   ├── icons/                        # icon-192, icon-512 (PWA) y timer (ventana flotante)
│   ├── icon.tsx / apple-icon.tsx     # Favicons generados
│   ├── manifest.ts                   # Web App Manifest (PWA: iconos, capturas, accesos)
│   ├── screenshots/[variant]/route.tsx # Capturas del manifest generadas con ImageResponse
│   ├── layout.tsx                    # Layout raíz: themeInitScript (tema y barra), fuentes,
│   │                                 # Toaster, SW
│   ├── page.tsx                      # Landing pública
│   └── globals.css                   # Paleta, escala tipográfica, barra lateral, Tiptap
├── components/
│   ├── agenda/                       # AgendaClient (vista semanal de fechas límite)
│   ├── dashboard/                    # TodayStats, DueToday, LocalDate, ColombiaClock
│   ├── habits/                       # HabitsClient, HabitTracker, HabitMetricCards, HabitChart,
│   │                                 # HabitHeatmap, HabitList, HabitFormModal, HabitQuantityPopover
│   ├── landing/                      # ShowcaseSection, mockups
│   ├── notes/                        # NotesClient (cuadernos), NotebookClient (secciones y
│   │   │                             # páginas), NoteEditor (página), SpiralNotebookIcon,
│   │   │                             # PaperPickerModal, NotebookFormModal, SectionFormModal
│   │   ├── editor/                   # Cinta de texto: extensions.ts, HomeToolbar, InsertToolbar
│   │   │                             # (+ TableToolbar), ColorMenu, LinkMenu, ribbon.tsx
│   │   └── canvas/                   # InkWorkspace (cinta + modos), NotePage (capas y punteros),
│   │       │                         # PenToolbar, PaperMenu (+ «Recortar al contenido»),
│   │       │                         # PageSizeMenu («Ampliar hoja»), render (ventanas de lienzo),
│   │       │                         # PagePreview, useCanvasPersistence, useInkSettings
│   │       └── objects/              # ObjectLayer, ObjectView, ObjectToolbar, ObjectEditors
│   ├── tasks/                        # TasksClient, KanbanColumn, TaskCard, TaskModal
│   ├── timer/                        # TimerProvider (motor global), TimerClient, TimerIndicator,
│   │                                 # MiniTimer, ActiveBreakModal, SessionHistory, SessionForm, StudyStats,
│   │                                 # StudyGoals, StudyGoalsForm y PomodoroSettingsForm
│   │                                 # (los dos formularios también en Configuración)
│   ├── categories/                   # CategoriesClient, CategoryForm, CategoryList
│   ├── settings/                     # SettingsClient (pantalla de Configuración)
│   └── shared/                       # Sidebar (barra lateral + panel móvil), ThemeToggle,
│                                     # UserAvatar, ProfileClient, ServiceWorkerRegistrar, Modal,
│                                     # ConfirmProvider, CommandPalette, InstallPrompt, ColorPicker
├── lib/
│   ├── supabase/
│   │   ├── client.ts                 # Cliente para Client Components (browser)
│   │   ├── server.ts                 # Cliente para Server Components / route handlers
│   │   └── middleware.ts             # updateSession(): refresco de sesión + guard de rutas
│   ├── models/                       # Capa de modelos OOP (ver §5)
│   │   ├── BaseModel.ts              # Clase base + ModelError
│   │   ├── CategoryModel.ts · TaskModel.ts · NoteModel.ts · SessionModel.ts
│   │   ├── HabitModel.ts             # Hábitos + lectura de registros
│   │   ├── NotebookModel.ts · NotebookSectionModel.ts  # Cuadernos y secciones
│   │   ├── FolderModel.ts            # OBSOLETO (carpetas → cuadernos, migración 011)
│   │   ├── SearchModel.ts            # Búsqueda global (RPC search_everything)
│   │   └── index.ts                  # Reexporta modelos y sus tipos Create/Update
│   ├── services/
│   │   └── StudyHubSoapService.ts    # Lógica de negocio expuesta por SOAP
│   ├── api/
│   │   ├── helpers.ts                # getAuthContext(), parseBody(), ok(), errorResponse()
│   │   ├── schemas.ts                # Esquemas Zod compartidos (API + actions + formularios)
│   │   └── actions.ts                # ActionResult, requireUser(), parseInput()
│   ├── stats.ts                      # ÚNICA fuente de las métricas de estudio (ver §5.6)
│   ├── stats.test.ts                 # Tests de lib/stats.ts (vitest)
│   ├── deadlines.ts                  # Lectura de tasks.deadline (fecha de calendario en UTC)
│   ├── deadlines.test.ts             # Tests de lib/deadlines.ts (vitest)
│   ├── habits.ts + .test.ts          # ÚNICA fuente de las métricas de hábitos (ver §5.7)
│   ├── timer.ts + .test.ts           # Estado guardado del reloj: valor por defecto,
│   │                                 # phaseMinutes (duración del tramo) y normalizeTimerState
│   ├── active-break.ts + .test.ts    # Pausa activa: cuándo se ofrece, ejercicios y duración (§8.3)
│   ├── tick-worker.ts                # Latido en un Worker (reloj y cuenta atrás de la pausa)
│   ├── clock.ts + .test.ts           # Reloj de Colombia: desfase con el servidor, formato
│   ├── autosave.ts + .test.ts        # Reglas puras del autoguardado: snapshotOf, shouldSave, retryDelay
│   ├── ink/                          # Tinta, funciones puras (ver §5.8): points, geometry,
│   │                                 # simplify, eraser, calligraphy, recognize, history,
│   │                                 # merge, serialize, tools, ids + ink.test.ts,
│   │                                 # input (+ input.test.ts): modo de entrada y routePointer,
│   │                                 # pan (+ pan.test.ts): desplazamiento con el dedo, inercia e isTap,
│   │                                 # page (+ page.test.ts): tamaño de la hoja (crecer, ampliar,
│   │                                 # recortar, combinar entre pestañas),
│   │                                 # viewport (+ viewport.test.ts): ventana de render de la tinta
│   ├── canvas/                       # Objetos de la página: objects, transform, shapes
│   │                                 # + canvas.test.ts
│   ├── math/expression.ts + .test.ts # Analizador seguro de y = f(x)
│   ├── editor/format.ts + .test.ts   # Reglas de formato de texto (tamaños, fuentes, sangría)
│   ├── offline.ts                    # Copia local del texto de las páginas (sin conexión)
│   ├── types.ts                      # Tipos de dominio compartidos (Profile, Note, Task, …)
│   └── utils.ts                      # cn() y utilidades
├── hooks/
│   ├── useMediaQuery.ts              # Suscripción a media queries (rejilla 2×2 del Kanban)
│   ├── useLocalToday.ts              # «Hoy» del navegador (null en el servidor)
│   ├── useHtmlPreference.ts          # Tema y barra lateral (atributo de <html> + localStorage)
│   ├── useSoundPreference.ts         # Sonido al terminar una sesión (studyhub_sound)
│   ├── useActiveBreakPreference.ts   # Alerta de pausa activa y su duración (studyhub_active_break)
│   └── useAutosave.ts                # Autoguardado con espera, sin bucles, reintentos y toasts con id (§5.8)
├── public/
│   ├── studyhub.wsdl                 # Contrato del servicio SOAP
│   ├── sw.js · offline.html          # Service worker (caché studyhub-v4) y página sin conexión
│   └── sounds/bell.wav               # Sonido al completar una sesión
├── proxy.ts                          # Middleware raíz (nombre de Next 16) → updateSession()
├── vitest.config.mts                 # Config de tests (fija TZ=America/Bogota y el alias @/)
└── supabase/
    └── migrations/                   # 001_initial · 002_categories_constraints · 003_user_goals
                                      # 004_stopwatch_mode · 005_data_integrity
                                      # 006_task_sessions · 007_global_search · 008_onboarding
                                      # 009_study_insights · 010_habits · 011_notebooks
                                      # 012_profile_f1 · 013_note_canvas_width
                                      # 014_remove_profile_f1 · 015_habits_fresh_start_2027
                                      # 016_habit_logs_skipped
```

> Nota: **no hay `tailwind.config.ts`** (Tailwind v4 se configura vía `@theme` en
> `globals.css`). El guard de rutas se aplica en **dos** capas: `proxy.ts` en la raíz —que es
> como Next 16 llama al antiguo `middleware.ts`— delega en `updateSession()` de
> `lib/supabase/middleware.ts` para refrescar la cookie de sesión y redirigir, y el Server
> Component `app/(app)/layout.tsx` vuelve a comprobar la sesión antes de renderizar (ver §7).

---

## 5. Arquitectura por capas

StudyHub separa responsabilidades en capas claras. **Al agregar funcionalidad, respetar esta
separación.**

1. **Capa de modelos (`lib/models/`) — acceso a datos y reglas de negocio.**
   Clases que extienden `BaseModel` (recibe un `SupabaseClient` por constructor). Cada modelo
   encapsula las queries a Supabase y validaciones de negocio, y lanza `ModelError` en caso de
   fallo. Exponen métodos como `findAllByUser`, `findById`, `create`, `update`, `delete`
   (y específicos, p. ej. `TaskModel.addSubtask`, `SessionModel.getStats`).
   Cada modelo declara sus tipos de entrada `CreateXInput` / `UpdateXInput`.
   - `CategoryModel`, `TaskModel` (+ subtareas), `NoteModel`, `SessionModel`, `HabitModel`
     (+ `findLogs`), `NotebookModel` (+ `ensureDefaultNotebook`, `findAllWithStats`),
     `NotebookSectionModel`, `SearchModel`. `FolderModel` está **obsoleto** (§6.1).
   - Todas las queries filtran por `user_id`; RLS en la base es la segunda línea de defensa.

2. **Esquemas de validación (`lib/api/schemas.ts`) — fuente única.**
   Todos los esquemas Zod de entrada viven aquí y los comparten los route handlers, las
   Server Actions y los formularios. **No duplicar un esquema en un componente**: importarlo.

3. **Capa de API REST (`app/api/**/route.ts`) — HTTP sobre los modelos.**
   Superficie de integración externa; la UI **no** la consume (ver §5.5).
   Cada recurso tiene su colección (`route.ts`) y su item (`[id]/route.ts`).
   Patrón obligatorio de cada handler:
   - `getAuthContext()` (de `lib/api/helpers.ts`) obtiene `{ supabase, userId }` o devuelve
     `401` si no hay sesión. Se comprueba con `isResponse(ctx)`.
   - `parseBody(req, esquema)` valida el cuerpo con **Zod** y devuelve `400` con
     `fieldErrors` si no encaja. Los handlers de item validan además que el `[id]` sea un UUID.
   - Instanciar el modelo correspondiente y delegar.
   - Responder con `ok(data)`; los fallos pasan por `errorResponse(e)`, que traduce la
     excepción al código HTTP correcto (404 / 409 / 400 / 500) y **no reenvía al cliente los
     mensajes crudos de Postgres**.

4. **Servicio SOAP (`app/api/soap/route.ts` + `lib/services/StudyHubSoapService.ts`).**
   Endpoint interoperable de **solo lectura** que reutiliza los modelos. Ver §6.3.

5. **Server Actions (`app/(app)/<ruta>/actions.ts`).**
   El camino de escritura de la UI. Ver §5.5.

6. **Capa de UI.**
   - **Server Components** por defecto (páginas en `app/`): hacen el fetch inicial con el
     cliente de servidor (`lib/supabase/server.ts`) y pasan datos a componentes cliente.
   - **Client Components** (`*Client.tsx`, con `'use client'`): interactividad, estado local
     y optimistic updates. Escriben vía Server Actions o, para lo trivial, con
     `lib/supabase/client.ts` (ver §5.5).

### 5.5 Cómo escribe la UI: Server Actions vs. Supabase directo

Durante un tiempo convivieron dos caminos de escritura sin criterio: los modelos y la API
REST existían, pero **ninguna** escritura de la interfaz pasaba por ellos —los componentes
insertaban directo contra Supabase—, así que las reglas de negocio de `lib/models/` no
llegaban a ejecutarse nunca. La regla ahora es explícita:

| Operación | Camino | Por qué |
|-----------|--------|---------|
| Crear/editar/borrar tarea, subtarea | **Server Action** (`tasks/actions.ts`) | `TaskModel` recorta el título, calcula `position` y comprueba pertenencia |
| Guardar sesión de estudio | **Server Action** (`timer/actions.ts`) | `SessionModel` valida el rango según el modo |
| Metas de estudio, perfil | **Server Action** | rangos y longitudes que replican los CHECK de la base |
| CRUD de categorías | **Server Action** (`categories/actions.ts`) | unicidad, longitud y color hex |
| Marcar tarea completada, mover de cuadrante | Supabase directo | cambio de estado sin reglas; el viaje extra solo añadiría latencia al arrastre |
| Marcar/borrar subtarea | Supabase directo | ídem |
| Crear/editar/archivar/restaurar/eliminar/reordenar hábito | **Server Action** (`desarrollo-personal/actions.ts`) | `HabitModel` recorta el nombre, valida la regla cruzada `kind`/`target_value` y los días programados |
| Marcar un día o escribir el valor de un hábito | Supabase directo (`upsert` sobre `(habit_id, log_date)`) | alta frecuencia; actualización optimista que se revierte con un toast si falla. Los CHECK protegen los datos |
| Crear/renombrar/recolorear/reordenar/eliminar cuaderno y sección | **Server Action** (`notes/actions.ts`) | longitudes, color hex, `position` y pertenencia del cuaderno padre |
| Mover una página a otra sección | **Server Action** (`movePageAction`) | comprueba que la sección destino sea del usuario y recalcula `position` |
| Crear/borrar página | Supabase directo (`components/notes/createPage.ts`) | solo aplica valores por defecto |
| Autoguardado del texto de la página, subida de imágenes | Supabase directo (`useAutosave`) | alta frecuencia (1 s tras escribir) y Storage es del cliente |
| Autoguardado de tinta y objetos (`note_canvas`) | Supabase directo (`useCanvasPersistence`) | alta frecuencia (1,5 s tras el último trazo); control de versión optimista, ver §5.8 |
| Cambiar el papel de una página | Supabase directo | flip de estado; lo valida `updatePaperSchema` y el CHECK de `paper_spacing` |

**Al añadir una escritura nueva:** si toca una regla de negocio, va por Server Action y la
regla vive en el modelo. Si es un flip de estado, va directa. Ante la duda, Server Action.

Las Server Actions **no lanzan** hacia el cliente: devuelven `ActionResult<T>`
(`lib/api/actions.ts`), un resultado discriminado con `error` y `fieldErrors`. Una excepción
en una Server Action llega al navegador como un error opaco en producción, así que los fallos
previsibles se modelan como datos. Helpers disponibles: `requireUser()`, `parseInput()`,
`actionOk()`, `actionErr()` y `actionError()`.

7. **Métricas de estudio (`lib/stats.ts`) — fuente única.**
   Ver §5.6. **Ninguna pantalla debe calcular métricas de estudio por su cuenta.**

8. **Métricas de hábitos (`lib/habits.ts`) — fuente única.** Ver §5.7.

**Tipos de dominio** compartidos en `lib/types.ts`: `Profile`, `Note`, `Task`, `Subtask`,
`Category`, `TaskQuadrant`, `StudySession`, `StudyMode`, `TimerMode`, `TimerState`, `Habit`, `HabitLog`,
`HabitKind`, `Notebook`, `NotebookSection`, `PaperType`, `NoteCanvas`, `InkStroke`, `InkTool`,
`CanvasObject` (unión discriminada por `type`: `shape` · `chart` · `cartesian`), `ShapeData`,
`ShapeKind`, `LineStyle`, `ChartData`, `ChartType`, `CartesianData`. `Folder` y
`Note.folder_id` quedan marcados `@deprecated`.

### 5.6 Métricas de estudio: `lib/stats.ts`

Todas las métricas (minutos por semana, racha, promedio diario, buckets diarios, totales por
categoría) viven en `lib/stats.ts` y las consumen el dashboard, `StudyStats`, `StudyGoals` y
`SessionModel.getStats()` (que a su vez alimenta SOAP). Antes cada pantalla tenía su propia
versión y las cuatro devolvían números distintos para la misma semana.

Dos reglas que el módulo hace cumplir y que **hay que respetar al añadir métricas nuevas**:

- **Usar `actual_duration_seconds`, nunca `duration_minutes`.** `duration_minutes` es la
  duración *planeada* (y es `null` en modo cronómetro); solo `actual_duration_seconds` refleja
  lo que se estudió de verdad.
- **Agrupar días con `localDayKey()`, nunca con `toISOString().slice(0, 10)`.** El segundo
  convierte a UTC primero, así que en UTC−5 una sesión de las 19:30 se contaba como del día
  siguiente: rompía la gráfica diaria, la meta diaria y la racha.

Las funciones son puras y reciben `now` por parámetro, así que se prueban con fecha fija.
`lib/stats.test.ts` cubre ambas reglas con tests de regresión explícitos.

Las sesiones para estadísticas se traen con `SessionModel.findForStats()` (último año, columnas
mínimas), **no** con el `limit(50)` del historial: derivar la racha de esa ventana la cortaba
en seco a partir de la sesión 51.

### 5.7 Métricas de hábitos: `lib/habits.ts`

Igual que `lib/stats.ts`: funciones puras que reciben `now`, con `lib/habits.test.ts`.
**Ninguna pantalla calcula métricas de hábitos por su cuenta.**

- **Día evaluable** (`isEvaluableDay`): está en `schedule_days`, es ≥ `start_date`, ≤ hoy
  (local) y anterior a `archived_at`. Los días futuros y los no programados no cuentan, ni a
  favor ni en contra.
- **Cumplimiento de un día** (`completionOf`): `boolean` → 1 si `value = 1`; `quantity` →
  `min(value / target_value, 1)` (parcial: 6 de 8 vasos = 75 %). «Cumplido» es llegar a 1.
- **Diario** = promedio de los hábitos evaluables ese día. **Semanal, mensual y anual** =
  suma de cumplimientos ÷ días evaluables del periodo (semana de domingo a sábado).
- **Semana de domingo a sábado en toda la app.** La decide solo `startOfLocalWeek()` de
  `lib/stats.ts`; la usan las métricas y la meta semanal (`minutesSinceWeekStart`), el rango
  «Esta semana» de las estadísticas, la agenda, `weekRange()`/`chartSeries()` de hábitos y los
  dos mapas de calor (filas de domingo a sábado). Ningún consumidor calcula el inicio de
  semana por su cuenta. `schedule_days` no cambió: 0 ya era domingo.
- **Año de hábitos** (`HABIT_YEAR_STARTS`, `habitPeriodOf`, `habitMonthRange`,
  `habitYearRange`): un año de hábitos empieza el 1 de enero salvo los de
  `HABIT_YEAR_STARTS`. **2027 empieza el lunes 28/12/2026** («borrón y cuenta nueva»):
  enero de 2027 va del 28/12/2026 al 31/01/2027 y diciembre de 2026 acaba el 27. Los
  registros anteriores se borraron y los `start_date` se movieron al 28/12/2026
  (`015_habits_fresh_start_2027.sql`). Tracker, tarjetas, gráfica y mapa de calor usan
  `monthRange`/`yearRange`/`habitPeriodOf`, nunca `getFullYear()`/`getMonth()` de `now`.
- **Cuadrícula del tracker** (`trackerDays(year, month, now)`): en el mes en curso devuelve
  `anchorKey`, el domingo de la semana actual, y si ese domingo cae en el mes anterior
  antepone esos días (`outside: true`; p. ej. el 01/12/2026 se ven el 29/11 y el 30/11).
  `HabitTracker` desplaza el scroll para dejar esa columna junto a «Hábito» al montar y con
  «Hoy». Los días antepuestos son celdas normales; la columna «Mes» sigue midiendo solo el
  mes de hábitos visible (`habitMonthRange`). En los demás meses la cuadrícula empieza en el
  primer día del mes de hábitos (enero de 2027: el 28/12/2026, con esos 4 días marcados
  `outside`). Un año de `HABIT_YEAR_STARTS` no antepone días de antes de su inicio.
- **N/A** (`SKIPPED`, `countsOnDay`): un día evaluable marcado como N/A (`skipped`) se
  trata como no programado: no rompe ni suma a la racha y queda fuera de todos los
  porcentajes. `isEvaluableDay` solo decide si la casilla se puede marcar; las métricas usan
  `countsOnDay`. En el `LogIndex` el N/A es el valor `SKIPPED`; `logRowOf` lo convierte en
  la fila `{ value: 0, skipped: true }`. En el tracker, una casilla sí/no rota sin marcar →
  cumplido → N/A → sin marcar; las cuantitativas tienen el botón N/A en el popover.
- **Rachas** (`currentStreak`, `bestStreak`): solo días que cuentan; un día no programado o
  en N/A no rompe la racha.
- `log_date` es una fecha de calendario (`date`), nunca `timestamptz`, y se agrupa con
  `localDayKey()`. Hay test de la regresión de las 19:30 en Colombia.

### 5.8 Páginas: texto, tinta y objetos

Una página (`/notes/[noteId]`) es un lienzo lógico de `page_width` × `page_height` escalado
con CSS. Texto, tinta y objetos comparten ese sistema de coordenadas (origen en la esquina
superior izquierda), así la tinta no se descoloca al cambiar el tamaño de la ventana. Capas, de
abajo arriba (`NotePage.tsx`): papel → resaltador → texto (Tiptap) → objetos (`ObjectLayer`) →
tinta → trazo en curso → selección.

**Tamaño de la hoja (`lib/ink/page.ts`, constantes en `lib/ink/points.ts`).**
- **Columna del texto:** `TEXT_COLUMN_WIDTH = 960`. El texto con teclado (Tiptap, con
  `width` explícito, nunca `w-full`), el título y «Ajustar al ancho» (`fitScale`) usan siempre
  la columna: el texto no se reacomoda aunque la hoja crezca. `PAGE_WIDTH` ya no existe.
- **Hoja:** de `MIN_PAGE_WIDTH` (960) a `MAX_PAGE_WIDTH` (4800) de ancho y hasta
  `MAX_PAGE_HEIGHT` (6790 = 5 × `DEFAULT_PAGE_HEIGHT`) de alto. Solo la tinta, las formas, las
  gráficas y las imágenes usan el espacio a la derecha de la columna.
- **Crece solo hacia la derecha y hacia abajo**, nunca a la izquierda ni arriba: las
  coordenadas de lo escrito no se mueven. `growForBounds` al soltar un trazo (no durante: la
  captura del puntero registra los puntos que pasan del borde), al mover, escalar o duplicar con
  el lazo, al crear o editar objetos y al insertar gráficas, planos e imágenes. Margen
  `GROW_MARGIN` (240), paso `GROW_STEP` (480).
- **El texto con teclado** solo hace crecer el alto (`growForText`, vía `ResizeObserver`) y
  **sin** el tope de 6790: la hoja recorta lo que se sale (`overflow: hidden`) y el texto
  quedaría oculto. Las páginas que ya eran más altas que 6790 conservan su alto.
- **«Ampliar hoja»** (`PageSizeMenu`, junto a «Papel», en todas las pestañas): +960 a la
  derecha o +1358 hacia abajo (`expandPage`); cada acción se deshabilita al llegar al límite con
  el motivo escrito. **«Recortar al contenido»** (menú de papel, `trimToContent`): reduce a lo
  usado más `GROW_MARGIN`, sin bajar de 960 × 1358 y sin cortar tinta, objetos ni texto. La
  hoja nunca se encoge sola. Ampliar y recortar no entran en la pila de deshacer.
- **Borde izquierdo fijo:** la hoja no usa `mx-auto`; su `marginLeft` la centra como si midiera
  solo la columna (depende del ancho de la vista y del zoom, nunca del ancho de la hoja), así
  al crecer lo escrito no salta y lo nuevo desborda por la derecha. La vista no se desplaza sola.
- **Combinación entre pestañas** (`mergePageSize`): a tres bandas por eje. Si aquí no cambió
  el tamaño, gana el remoto (un recorte de la otra pestaña se respeta); si solo cambió aquí,
  el local; si en las dos, el mayor. Después crece lo necesario para el contenido combinado y
  el alto del texto. **No volver a `max(local, remoto)`:** deshacía los recortes.

**Nitidez: ventanas de lienzo (`lib/ink/viewport.ts`, `render.ts`).** Un `<canvas>` no debe
pasar de ~16 Mpx (Safari en iPad, muchos Android) y una hoja de 4800 × 6790 a densidad 2
pediría 130 Mpx. Las tres capas (resaltador, tinta, trazo en curso) pintan la misma
**ventana**: la hoja entera si cabe en `MAX_CANVAS_PIXELS` con escala × densidad (una hoja
normal: no se repinta al desplazar), y si no, lo visible más `WINDOW_MARGIN` (¼ de la vista por
lado). La resolución es siempre la pedida: si el presupuesto no alcanza se reduce el margen,
no la nitidez. `nextWindow` decide si recolocarla (lo visible se salió, cambió la resolución
o la hoja vuelve a caber entera); `NotePage` lo comprueba una vez por fotograma al desplazar,
al cambiar el tamaño de la vista y durante el pellizco, y coloca los `<canvas>` sin React
(`placeCanvas`). `paintLayer` conserva el repintado parcial dentro de la ventana y solo dibuja
los trazos que la tocan. **No volver a lienzos del tamaño de la hoja con la resolución
recortada** (`canvasResolution` queda solo para la vista previa del cuaderno).

**Datos.** El texto vive en `notes.content` (Tiptap JSON). La tinta y los objetos viven
aparte, en `note_canvas` (una fila por página), para que los listados y la búsqueda no
carguen trazos. Trazo: `{ id, tool, color, size, opacity, points }` con
`points = [x, y, presión, …]` redondeado a 1 decimal. Lo que llega de la base se valida
campo a campo (`lib/ink/serialize.ts`, `lib/canvas/objects.ts`): un trazo u objeto corrupto
se descarta en vez de romper la página.

**Guardado del texto (`hooks/useAutosave.ts` + `lib/autosave.ts`).** `NoteEditor` usa
`useAutosave({ getSnapshot, save, delayMs: 1000, errorToastId: 'note-save-error' })`.
Reglas que hay que respetar al tocarlo (rompían la tablet: un UPDATE por segundo para
siempre y alertas acumuladas al volver de segundo plano):

- **Solo `markDirty()` programa un guardado**; ningún efecto depende del estado de guardado.
  Lo llaman `onUpdate` de Tiptap, el título, `addTag`/`removeTag` y el texto de los objetos.
- Antes de cada petición se compara `snapshotOf(campos)` (claves ordenadas) con la última
  guardada (`shouldSave`); si son iguales no hay petición. La instantánea de la nota tal como
  llega (normalizada por Tiptap en `onCreate`) se registra con `resetBaseline()`: abrir una
  página no guarda nada.
- Un guardado a la vez; «Guardando…» solo si tarda más de 400 ms (`SLOW_SAVE_MS`).
- Sin conexión o con la petición fallida → estado `'offline'` («Sin conexión · se guardará al
  reconectar»), reintento con `retryDelay` (2, 4, 8, 16 s, tope 30 s) y en el evento `online`.
- En segundo plano: un `flush()` y se suspenden temporizadores y reintentos; `pagehide` también
  hace `flush()`. `beforeunload` solo avisa si hay cambios reales.
- Toasts siempre con id (`note-save-error`, `ink-save-error`, `ink-merge`), solo con la pestaña
  visible y conexión, y a partir del segundo fallo seguido. El `<Toaster>` tiene `visibleToasts={3}`.
- El cliente de Supabase se memoriza (`useMemo`) en todo componente que lo use en callbacks.

**Guardado de tinta y objetos (`useCanvasPersistence`).** Autoguardado 1,5 s después del
último cambio, leyendo por `ref`, con las mismas reglas de conexión, segundo plano y toasts.
Control de versión optimista: `UPDATE … WHERE version = v`. Si otra pestaña guardó
antes, se trae lo suyo y se **combina a tres bandas por id** (`lib/ink/merge.ts`), así no se
pierde el trabajo de ninguna; el tamaño de la hoja se combina con `mergePageSize`. Cambiar el
tamaño (`growPage`, `setTextHeight`, `expand`, `trim`) marca la página como pendiente de
guardar y viaja en el mismo `UPDATE` (`page_width`, `page_height`). Deshacer/rehacer con pila propia (`lib/ink/history.ts`, 100
pasos), separada de la de Tiptap. Aviso a partir de 2 MB (`MAX_CANVAS_BYTES`). El indicador
de la barra muestra el peor estado de los dos: `offline` > `unsaved` > `saving` > `saved`.

**Modo de entrada (`lib/ink/input.ts`, ajuste `inputMode`).** Es **independiente de la
pestaña**: «Dibujar» solo muestra las herramientas de lápiz e «Inicio»/«Insertar» las de texto.
Se elige con el control segmentado de la barra superior (`InputModeSelector`, que
`InkWorkspace` pinta con un portal en el hueco `modeSlot` de `NoteEditor`) o con Alt+M:

| `inputMode` | Lápiz | Dedo | Ratón |
|---|---|---|---|
| `auto` «Lápiz y teclado» (por defecto) | dibuja | desplaza, zoom, cursor, selecciona objetos | texto |
| `draw` «Solo dibujo» | dibuja | desplaza; un toque corto selecciona objetos (con «Dibujar con el dedo»: dibuja; dos dedos: zoom y desplazamiento) | dibuja |
| `text` «Solo texto» | cursor y selección | desplaza, cursor | texto |

`routePointer()` decide cada `pointerdown` (`ink` · `eraser` · `text` · `scroll` · `gesture` ·
`object`); el botón lateral o el extremo borrador (`buttons & 2`, `buttons & 32`) borran en
`auto` y `draw`. En `auto` el lápiz escribe **encima** de formas y gráficas; solo las manipula
si ya están seleccionadas (los controladores de giro y tamaño llevan `data-canvas-object` del
objeto). `NotePage` lo aplica en `onPointerDownCapture`: con `ink`/`eraser` hace
`preventDefault()` + `stopPropagation()`, así el editor **no pierde el foco** y el teclado
sigue escribiendo mientras el lápiz dibuja. Los controles propios de la tinta llevan
`data-ink-ui` y la captura los deja pasar.

**Seleccionar un objeto en «Solo dibujo».** Los objetos no reciben punteros en este modo
(`ObjectLayer` solo pinta un contorno, sin controladores): el lápiz siempre dibuja, también
encima de una forma seleccionada, y el dedo siempre desplaza. Lo resuelve `NotePage`:
- **Toque corto con el dedo** (`handleTap`): se decide al levantar el dedo, con `isTap`
  (`lib/ink/pan.ts`: menos de 6 px y hasta 400 ms), sin segundo dedo y fuera de la ventana de
  rechazo de palma. `objectAtPoint` (`lib/canvas/transform.ts`) busca el objeto; el interior de
  una forma sin relleno también cuenta. En el papel vacío, deselecciona.
- **Lazo** (`selectInk`): tocar un objeto o rodear solo uno abre su pestaña; la caja del lazo
  sigue sirviendo para moverlo y escalarlo. Es la única vía con «Dibujar con el dedo» activo.
- Al dibujar o borrar se deselecciona **al terminar el trazo**, no al empezar: cambiar de pestaña
  puede cambiar el alto de la cinta y movería la hoja a mitad del trazo.
- Los atajos sobre el objeto (Supr, Ctrl+D, flechas) no actúan en este modo; se usan los botones
  de su pestaña. Supr sí borra lo seleccionado con el lazo.

**El lápiz nunca desplaza la hoja (`pageTouchAction`).** En `auto` y `draw` la hoja lleva
`touch-action: none` y el desplazamiento con un dedo lo hace la propia página (`beginPan` en
`NotePage`, inercia con `lib/ink/pan.ts`); en `text`, `pan-x pan-y` nativo. **No volver a
`pan-x pan-y` en los modos que dibujan:** `touch-action` no distingue lápiz de dedo, y frenar
al lápiz cancelando sus `touchstart` falla porque Chrome los entrega como no cancelables durante
la inercia de un desplazamiento anterior o con otro contacto ya desplazando; entonces el lápiz
desplazaba la hoja como un dedo y el trazo se perdía con un `pointercancel`. **Rechazo de
palma:** mientras el lápiz dibuja o flota sobre la hoja (`PALM_WINDOW_MS`), los contactos de piel
(`touchType: 'direct'`) se ignoran y no llegan al pellizco. **Ninguna interacción puede quedar
abierta:** un `pointerdown` de lápiz o ratón con otra interacción abierta cierra la anterior (su
`pointerup` se perdió), y también se cierran con `lostpointercapture`, `blur` de la ventana y
`visibilitychange`; si `setPointerCapture` falla no se empieza nada. Las herramientas leídas de
`localStorage` se validan con `isDrawTool`. Los contornos de los trazos terminados se guardan en
una caché (`WeakMap` en `render.ts`) y el lienzo del trazo en curso solo limpia la zona que pintó. Ctrl+Z en `auto` deshace la última capa modificada
(`lastLayerRef`: `'ink'` en cada `commit` de la tinta, `'text'` en `onUpdate` de Tiptap). Los
ajustes del lápiz se recuerdan en `localStorage` (`studyhub_ink_settings`), con `try/catch`;
los antiguos `penOnly`/`autoSwitch` migran a `inputMode: 'auto'`.

**Zoom y desplazamiento.** El pellizco es propio de la hoja en todos los modos: escuchas
táctiles nativas en `[data-ink-scroll]` (no Pointer Events: fuera de la hoja, con `pan-x pan-y`,
el navegador envía `pointercancel` en cuanto los dedos se mueven), zoom alrededor del punto medio de los
dedos y la escala en un estado local (`liveScale`) que solo se confirma en `pageZoom` al
soltar; la resolución de los `<canvas>` usa la escala confirmada (`renderScale`) y la ventana
de lienzo sigue a lo visible durante el pellizco. El anclaje del pellizco (`sheetOffset`,
`applyAnchor`) lee la posición real de la hoja en el DOM, así que funciona con la hoja ampliada
y su `marginLeft`. **Regla de maquetación:** todo contenedor flex que contenga algo de ancho
fijo (la hoja mide `page_width * scale`) lleva `min-w-0` en toda la cadena, o el hijo flex
crece con su contenido (`min-width: auto`) y el scroll horizontal nunca aparece.

**Texto (`components/notes/editor/`).** `buildEditorExtensions()` reúne las extensiones.
Tres son propias: `Indent` (Tab / Mayús+Tab fuera de listas y tablas, `data-indent`),
`LineSpacing` (múltiplos del renglón vía `--line-spacing`, para que el texto siga cayendo
sobre las líneas) y `FontSizeStep` (Ctrl+Mayús+> / <). Las reglas puras están en
`lib/editor/format.ts`. La barra se suscribe con `useEditorState`: en Tiptap 3 `useEditor` ya
no vuelve a renderizar en cada transacción. **Ctrl+K no se usa en el editor**: es la paleta de
comandos. La página vacía se ve en blanco, solo con el papel: no hay texto de ejemplo ni
extensión Placeholder.

**Objetos (`lib/canvas/`, `components/notes/canvas/objects/`).** `CanvasObject` es una caja sin
rotar `(x, y, width, height)` girada `rotation` grados alrededor de su centro; las líneas
tienen `height = 0`. `transform.ts` resuelve redimensionar (la esquina opuesta queda fija
aunque esté girado), girar, extremos de línea y lazo; `shapes.ts` los trazados SVG. Mientras
se arrastra, el cambio vive en un borrador y se confirma al soltar: **cada gesto es un solo
paso de deshacer**. El texto de los objetos se añade a `notes.content_text`
(`objectsSearchText`), así la búsqueda los encuentra.

**Color de las formas.** El estilo de las formas nuevas es `settings.shapeStyle`
(`useInkSettings`, persistido en `studyhub_ink_settings`). Lo cambian «Insertar › Formas»
(`InsertObjectsGroup`) y la pestaña «Forma», siempre con `ColorMenu` (paleta `INK_COLORS`), y se
usa hasta que se vuelva a cambiar. Las líneas ignoran el relleno. El texto de una forma nueva
nace del color del borde (`createShape`); las que salen de un trazo reconocido toman el color
del trazo. `RibbonPopover` admite un menú dentro de otro: Esc cierra solo el de dentro.

**Conversión a forma (`lib/ink/recognize.ts`).** Con el lápiz quieto 500 ms al terminar, se
ofrece la forma limpia más cercana (línea, rectángulo —también inclinado—, elipse,
triángulo). Heurística determinista: desviación respecto a la cuerda, figura cerrada,
esquinas tras Ramer–Douglas–Peucker y radio normalizado.

**Funciones y = f(x) (`lib/math/expression.ts`).** Analizador propio: convierte el texto en un
árbol de cierres que solo hacen aritmética y llaman a una lista fija de funciones de `Math`.
**Nunca usar `eval` ni `new Function`.** Admite multiplicación implícita (2x), `|x|`, ², ³,
coma decimal y `sen`/`raiz`. `sampleFunction` corta la curva en asíntotas y fuera del dominio.

---

## 6. Modelo de datos (Supabase)

Migraciones en `supabase/migrations/` (aplicar en orden en el SQL Editor de Supabase).
**Todas las tablas tienen RLS activado**; las políticas restringen el acceso a los registros
propios (`auth.uid() = user_id`, o el equivalente para `subtasks` vía la tarea padre).

Desde la **migración 005** las políticas son granulares (`SELECT`/`INSERT`/`UPDATE`/`DELETE`)
con `WITH CHECK` explícito en las de escritura, y `user_id` tiene `DEFAULT auth.uid()` en las
cinco tablas de usuario. Aun así, **los clientes envían `user_id` explícitamente** al insertar:
así el código no depende de un detalle del esquema y RLS sigue siendo quien verifica.

### 6.1 Tablas

**`profiles`** — creada por trigger `handle_new_user` al registrarse en `auth.users`.
| Columna | Tipo | Notas |
|---------|------|-------|
| id | uuid (PK, FK→auth.users) | |
| full_name | text | default '' (viene de `raw_user_meta_data`) |
| avatar_url | text | nullable |
| created_at | timestamptz | |
| daily_goal_minutes | integer | default 60, CHECK 5–480 · *migración 003* |
| weekly_goal_minutes | integer | default 300, CHECK 30–2400 · *migración 003* |
| pomodoro_focus_minutes | integer | default 25, CHECK 5–90 · *migración 009* · bloque de foco del Pomodoro (§6.2) |
| pomodoro_break_minutes | integer | default 5, CHECK 1–30 · *migración 009* |
| pomodoro_long_break_minutes | integer | default 15, CHECK 5–60 y ≥ descanso corto · *migración 009* |
| pomodoro_cycles_before_long_break | integer | default 4, CHECK 2–8 · *migración 009* |

> Las columnas `racing_number` y `favorite_team` (perfil F1, *migración 012*) se eliminaron
> en la *migración 014*: el enfoque de la app volvió a ser académico-profesional.

**`categories`** — materias/áreas compartidas por tareas y sesiones.
| Columna | Tipo | Notas |
|---------|------|-------|
| id | uuid (PK) | |
| user_id | uuid (FK) | |
| name | text | UNIQUE por usuario; CHECK longitud ≥ 2 · *migración 002* |
| color | text | default `#67b31f`; CHECK hex `^#[0-9a-fA-F]{6}$` · *migración 002* |
| created_at | timestamptz | |

**`folders`** — **OBSOLETA desde la migración 011.** Cada carpeta se convirtió en un cuaderno
(`notebooks.legacy_folder_id` guarda el origen). La tabla y `notes.folder_id` se conservan a
propósito hasta confirmar que el traspaso funcionó; se eliminarán en una migración posterior.
El código ya no las usa, salvo `FolderModel` y `/api/folders`, marcados obsoletos.

**`notebooks`** — cuadernos · *migración 011*
| Columna | Tipo | Notas |
|---------|------|-------|
| id · user_id | uuid | `user_id` con `DEFAULT auth.uid()` |
| name | text | CHECK 1–60 caracteres |
| color | text | default `#67b31f`, CHECK hex |
| default_paper | enum `paper_type` | `blank` · `ruled` · `grid` · `dotted`, default `ruled` |
| position | integer | orden manual, ≥ 0 |
| is_default | boolean | «Notas rápidas»; índice único parcial: uno por usuario |
| legacy_folder_id | uuid (FK→folders, UNIQUE) | carpeta de origen; evita duplicar al reejecutar |
| created_at / updated_at | timestamptz | `updated_at` vía trigger |

**`notebook_sections`** — secciones · *migración 011*: `id`, `notebook_id` (FK, CASCADE),
`user_id`, `name` (1–60), `color` (hex), `position`, `created_at`. RLS comprueba además que el
cuaderno padre sea del usuario.

**`notes`** — cada fila es una **página**.
| Columna | Tipo | Notas |
|---------|------|-------|
| id | uuid (PK) | `/notes/[noteId]` sigue siendo el enlace de la página |
| user_id | uuid (FK) | |
| section_id | uuid (FK→notebook_sections, CASCADE) | **NOT NULL** · *migración 011*. Un trigger `BEFORE INSERT` asigna la sección por defecto si llega vacía (lo necesita la nota de bienvenida de la 008) |
| paper_type | enum `paper_type` | default `ruled` · *011* |
| paper_spacing | smallint | separación de renglones en px lógicos, CHECK 16–64, default 32 · *011* |
| position | integer | orden dentro de la sección · *011* |
| folder_id | uuid | **obsoleta** (ver `folders`) |
| title | text | default 'Sin título' |
| content | jsonb | documento Tiptap |
| content_text | text | texto plano para la búsqueda: el del editor **más** el de formas y gráficas |
| tags | text[] | |
| created_at / updated_at | timestamptz | `updated_at` vía trigger |

**`note_canvas`** — tinta y objetos de una página · *migración 011*
| Columna | Tipo | Notas |
|---------|------|-------|
| note_id | uuid (PK, FK→notes, CASCADE) | una fila por página, creada al primer trazo |
| user_id | uuid | |
| strokes | jsonb | array de `InkStroke`, CHECK `jsonb_typeof = 'array'` |
| objects | jsonb | array de `CanvasObject` (formas, gráficas, planos), ídem |
| page_height | integer | alto lógico, CHECK 400–100000. La interfaz no lo hace crecer con tinta, objetos ni el botón por encima de 6790 (`MAX_PAGE_HEIGHT`); el texto con teclado sí puede, y las páginas que ya eran más altas lo conservan |
| page_width | integer | ancho lógico de la hoja, default 960, CHECK 960–4800 · *migración 013*. La columna del texto mide siempre 960 (§5.8) |
| version | integer | sube en cada guardado; control de escrituras concurrentes (§5.8) |
| updated_at | timestamptz | vía trigger |

**`habits`** — *migración 010*
| Columna | Tipo | Notas |
|---------|------|-------|
| id · user_id | uuid | |
| name | text | recortado, CHECK 1–80 |
| color | text | default `#67b31f`, CHECK hex |
| icon | text | nombre de icono de lucide, opcional |
| kind | enum `habit_kind` | `boolean` (sí/no) · `quantity` (meta numérica) |
| target_value | numeric | CHECK cruzado: `> 0` si `quantity`, `null` si `boolean` |
| unit | text | opcional, ≤ 20 («vasos», «min») |
| schedule_days | smallint[] | 0 = domingo … 6 = sábado, no vacío, default los 7 |
| start_date | date | default la fecha de hoy en Bogotá |
| archived_at | timestamptz | `null` = activo; archivar conserva el historial |
| position | integer | orden manual |
| created_at | timestamptz | |

**`habit_logs`** — *migración 010*: `id`, `habit_id` (FK, CASCADE), `user_id`, `log_date`
(**`date`**, día de calendario local, nunca `timestamptz`), `value` (numeric ≥ 0; 1 o 0 en
los sí/no), `skipped` (*migración 016*: N/A, día de descanso o imprevisto; CHECK
`habit_logs_skipped_zero`: con `skipped` el valor es 0), `created_at`, `updated_at`.
`UNIQUE (habit_id, log_date)` permite el `upsert` idempotente. RLS comprueba que el hábito
sea del usuario.

Índice full-text español: `notes_search_idx` GIN sobre `to_tsvector('spanish', title || ' ' || content_text)`.
Bucket de Storage **`notes-images`** (público) para imágenes de notas, con políticas de
select/insert/delete.

**`tasks`**
| Columna | Tipo | Notas |
|---------|------|-------|
| id | uuid (PK) | |
| user_id | uuid (FK) | |
| title | text | |
| description | text | nullable |
| quadrant | enum `task_quadrant` | `urgent_important`, `not_urgent_important`, `urgent_not_important`, `not_urgent_not_important` (default `not_urgent_important`) |
| deadline | timestamptz | nullable |
| category_id | uuid (FK→categories, SET NULL) | nullable |
| completed | boolean | default false |
| position | integer | orden dentro del cuadrante (drag & drop) |
| created_at / completed_at | timestamptz | `completed_at` se setea al completar |

**`subtasks`** — id · task_id (FK→tasks, CASCADE) · title · completed · position.
RLS por pertenencia a la tarea del usuario.

**`study_sessions`**
| Columna | Tipo | Notas |
|---------|------|-------|
| id | uuid (PK) | |
| user_id | uuid (FK) | |
| category_id | uuid (FK, SET NULL) | nullable |
| duration_minutes | integer | **nullable** · duración *planeada*; `null` en modo cronómetro. CHECK 1–1440 · el modelo valida 10–45 al crear `simple` (10–120 al editar) y 5–90 en `pomodoro` (§6.2) · *migración 005* |
| actual_duration_seconds | integer | tiempo real transcurrido · CHECK ≥ 0 · **la métrica que usan todas las estadísticas** |
| mode | enum `study_mode` | `simple`, `pomodoro`, `stopwatch` (*migración 004*), `manual` (*migración 009*) |
| pomodoro_cycles_completed | integer | default 0 · bloques de la tanda completados al guardar un bloque de Pomodoro (incluido él si llegó al final) |
| started_at | timestamptz | |
| completed_at | timestamptz | null = sesión abandonada |
| notes | text | nullable |
| focus_rating | text | nullable · CHECK `focused`/`ok`/`distracted` · *migración 009* |

### 6.2 Notas sobre los modos de estudio

`StudyMode = 'simple' | 'stopwatch' | 'pomodoro' | 'manual'` (modo de una sesión guardada).
El reloj cronometra `TimerMode = 'simple' | 'stopwatch' | 'pomodoro'`.

- **simple** — **«Trabajo profundo»** en la interfaz (el valor interno no cambió): cuenta
  regresiva de 10 a 45 min, en pasos de 5 (`MIN_TIMER_MINUTES`, `MAX_DEEP_WORK_MINUTES` en
  `lib/models/SessionModel.ts`; los usan el slider, el anillo y la validación).
- **stopwatch** — cronómetro ascendente, sin meta. No tiene duración planeada.
- **pomodoro** — bloques de foco y descansos con las duraciones del perfil (`pomodoro_*`,
  migración 009; por defecto 25/5/15 y 4 bloques por tanda). Cada **bloque de foco** se guarda
  como su propia sesión (`duration_minutes` = duración del bloque, 5–90) con
  `pomodoro_cycles_completed`; **los descansos no se guardan** (no son estudio). Las fases no
  se encadenan solas: al terminar un bloque el reloj espera en el descanso que toca («Iniciar
  descanso» o «Siguiente bloque») y al terminar el descanso espera a que se inicie el siguiente
  bloque. Detener durante un descanso no guarda nada; detener con el reloj parado entre fases
  reinicia la tanda. Cambiar de modo también la reinicia. La duración de cada tramo sale de
  `phaseMinutes(state, ajustes)` (`lib/timer.ts`), nunca de `durationMinutes`.
- **manual** — sesión escrita a mano después de estudiar (migración 009). Tampoco tiene
  duración planeada; se distingue de `simple` a propósito para que el historial no presente
  como cronometrado lo que es recordado.

**Ajustes del Pomodoro.** El layout de `(app)` los lee del perfil y se los pasa a
`TimerProvider` (`initialPomodoro`), que los expone como `pomodoro` / `setPomodoro`. Se editan
con `PomodoroSettingsForm` en la pestaña «Metas» de /timer y en Configuración › Pomodoro, vía
`updatePomodoroAction` (`updatePomodoroSchema`, que replica el CHECK de la 009 incluida la
regla «descanso largo ≥ corto»); al guardar, el formulario entrega al reloj lo que confirmó el
servidor. El latido y el guardado leen los ajustes por `pomodoroRef`, así que un cambio con el
reloj en marcha se aplica al tramo en curso.

**Rangos de `duration_minutes` (`PLANNED_RANGE`).** Cada modo tiene una regla al **crear** y
otra al **editar**:

| Modo | Crear | Editar |
|---|---|---|
| `simple` | 10–45 | 10–120 |
| `pomodoro` | 5–90 | 5–90 |
| `stopwatch`, `manual` | `null` obligatorio | `null` obligatorio |

Crear aplica las reglas de hoy; editar corrige una sesión ya existente y usa el rango que regía
cuando se creó. La base no guarda con qué versión se grabó cada fila, así que la edición
conserva el rango histórico más amplio: corregir una sesión antigua de 60 min no debe fallar
por una regla que no existía cuando se estudió. El CHECK de la base (1–1440) no cambió.

**Estado guardado del reloj** (`studyhub_timer_state`, `lib/timer.ts`). `normalizeTimerState`
convierte lo que haya guardado (de cualquier versión) en un `TimerState` válido: ajusta la
duración de «Trabajo profundo» a 10–45 (también con el reloj en marcha), conserva la fase y los
bloques de la tanda en Pomodoro (una fase desconocida o ausente vuelve a `focus`) y deja un modo
desconocido en «Trabajo profundo» detenido, conservando tarea y categoría.

### 6.3 Servicio SOAP (interoperabilidad)

- **WSDL:** `public/studyhub.wsdl`. `GET /api/soap` devuelve el WSDL; `POST /api/soap` procesa
  un envelope SOAP 1.1 con `node-soap`. El WSDL se cachea en memoria por proceso (antes se
  releía de disco y se reparseaba en cada petición).
- **Autenticación:** `POST /api/soap` **requiere sesión** y devuelve un `soap:Fault` 401 si no
  la hay. El `userId` que declara el WSDL se acepta por compatibilidad pero **no se usa para
  consultar**: la identidad sale siempre de `auth.getUser()`. Si el del envelope no coincide
  con la sesión, la operación falla con un Fault 403. Antes cada operación consultaba con el
  `userId` que le enviaran, sin comprobar sesión.
- **Operaciones (solo lectura):** `GetCategories`, `GetTaskStats`, `GetStudyStats`, que
  delegan en los modelos (`CategoryModel`, `SessionModel`) o en queries directas.
  Implementación en `lib/services/StudyHubSoapService.ts` (`buildSoapServiceObject` arma la
  forma `service → port → operation` que espera node-soap y recibe el usuario de la sesión).

---

## 7. Autenticación y protección de rutas

- **Auth:** Supabase Auth (email + password) vía `@supabase/ssr`.
- **Páginas públicas:** `/`, `/login`, `/register`, `/forgot-password`, `/reset-password`.
- **Recuperación de contraseña:** flujo completo por email (`forgot-password` → email →
  `reset-password`).
- **Guard efectivo:** el Server Component `app/(app)/layout.tsx` obtiene el usuario con
  `supabase.auth.getUser()` y hace `redirect('/login')` si no hay sesión. Todas las páginas
  bajo `(app)` quedan protegidas por este layout.
- **`proxy.ts` + `lib/supabase/middleware.ts`** (`updateSession`) refrescan la sesión y
  redirigen en las rutas protegidas: `/dashboard`, `/desarrollo-personal`, `/notes`, `/tasks`,
  `/timer`, `/agenda`, `/categories`, `/configuracion`, `/profile`. Una ruta protegida nueva va en **los dos**
  sitios: el `matcher` de `proxy.ts` e `isProtectedRoute`.
- **Clientes Supabase:** usar `lib/supabase/server.ts` en Server Components / route handlers y
  `lib/supabase/client.ts` en Client Components.

---

## 8. Módulos funcionales

### 8.1 Notas (`/notes`) — cuadernos, secciones y páginas
- **`/notes`**: cuadrícula de cuadernos dibujados con `SpiralNotebookIcon` (tapa del color del
  cuaderno y argollas), con número de secciones y páginas y última edición. Crear,
  renombrar, recolorear (12 colores + hexadecimal) y eliminar (con `useConfirm`, indicando
  cuántas secciones y páginas se borran). La búsqueda y el filtro por etiquetas recorren todos
  los cuadernos y muestran a qué cuaderno y sección pertenece cada resultado. Un usuario sin
  cuadernos recibe «Notas rápidas › General» (`NotebookModel.ensureDefaultNotebook`).
- **`/notes/cuaderno/[notebookId]`**: pestañas de secciones con su color (reordenables con
  `@dnd-kit`), lista de páginas de la sección activa y «Nueva página» con selector de papel
  (vista previa) que preselecciona el papel por defecto del cuaderno.
- **`/notes/[noteId]`**: migas de pan «Cuaderno › Sección › Página», panel lateral plegable
  con las páginas de la sección, «Mover a…», etiquetas, título y la página (§5.8). Cinta con
  pestañas:
  - **Inicio**: deshacer/rehacer; tipo de letra (Roboto, Arial, Georgia, Times New Roman,
    Verdana, Courier New, Caveat); tamaño 8–72 pt con A+/A−; negrita, cursiva, subrayado,
    tachado, subíndice, superíndice; color de texto y de resaltado; borrar formato; H1–H3;
    listas con viñetas, numeradas y de verificación; sangría; alineación; interlineado; cita,
    código y enlace.
  - **Dibujar**: bolígrafo, lápiz de grafito, pluma caligráfica, marcador y resaltador;
    borrador por trazo y por área; lazo (tinta y objetos); grosor 0,5–24 px; 16 colores,
    personalizado y recientes; opacidad; 4 lápices favoritos; regla; ajustes del lápiz.
  - **Insertar**: formas (línea, flecha, rectángulo, rectángulo redondeado, elipse,
    triángulo, rombo, estrella, llamada) con color de borde y de relleno antes de dibujarlas,
    gráfica de datos (barras, líneas, circular; hasta
    12 filas y 3 series), plano cartesiano y función y = f(x) (hasta 4); tabla, imagen
    (Storage `notes-images`), enlace, línea horizontal, cita y código.
  - Contextuales: **Tabla** (con el cursor en una tabla) y **Forma / Gráfica / Plano** (con un
    objeto seleccionado, en todos los modos de entrada: estilo, texto, girar, orden, duplicar,
    eliminar, editar datos).
  - La cinta se fija arriba o abajo; en pantallas táctiles los botones miden 44 × 44 px.
- Menú de papel: tipo, separación, color del papel (blanco, crema, gris oscuro), margen rojo y
  tamaño de la hoja con «Recortar al contenido».
- **Hoja expandible:** crece sola a la derecha y hacia abajo al escribir cerca del borde, y con
  «Ampliar hoja» (+1 hoja a la derecha o hacia abajo), hasta 5 hojas por eje (§5.8). Renglones,
  cuadrícula y puntos continúan en la zona nueva; la línea de margen sigue a la izquierda.
- Autoguardado del texto (1 s) y de la tinta (1,5 s) con un indicador común Guardado /
  Guardando / Sin guardar / Sin conexión. Selector de modo de entrada «Lápiz y teclado» /
  «Solo dibujo» / «Solo texto» junto al indicador (Alt+M). Eliminar página con confirmación.

### 8.2 Tareas (`/tasks`)
- Kanban de 4 cuadrantes (matriz de Eisenhower) con `@dnd-kit`. Acentos de color por cuadrante
  (rojo/verde/amarillo/gris). Componentes: `TasksClient`, `KanbanColumn`, `TaskCard`, `TaskModal`.
- Tarjeta: checkbox de completado, badge de categoría, deadline (resaltado si vence hoy/vencida),
  contador de subtareas.
- Modal de detalle: título, descripción, selector de cuadrante, deadline, categoría (crear
  inline), subtareas, eliminar.
- Drag & drop actualiza `quadrant`/`position` con **optimistic updates**. Filtro por categoría
  y toggle de completadas.

### 8.3 Tiempo de estudio (`/timer`)
- **El reloj es global:** el motor (estado, latido, guardado de la sesión, avisos, ventana
  flotante) vive en `TimerProvider`, montado en `app/(app)/layout.tsx`, y se consume con
  `useTimer()`. Así la sesión sigue corriendo y se registra al terminar aunque el usuario esté
  en notas, tareas o la agenda. Hay dos vistas sobre él: `TimerClient` (pantalla completa de
  `/timer`) y `TimerIndicator` (reloj compacto abajo a la izquierda en el resto de páginas,
  desplazado con `--sidebar-width`, visible con una sesión en marcha o con un Pomodoro
  esperando entre fases, con pausar/reanudar/detener, «Descansar» / «Siguiente bloque» y
  ventana flotante). `TimerClient` se entera de las sesiones
  guardadas con `onSessionSaved()` para refrescar el historial y las estadísticas.
- `TimerClient` con tres modos, **Trabajo profundo** (`simple`, regresiva de 10 a 45 min),
  **Cronómetro** (`stopwatch`, ascendente) y **Pomodoro** (§6.2); las etiquetas salen de
  `TIMER_MODE_LABELS`. En Pomodoro el reloj muestra la fase («Foco · bloque N», «Descanso»,
  «Descanso largo»), los puntos de los bloques de la tanda y el anillo en gris durante los
  descansos. Selector de tarea y categoría. Controles iniciar/pausar/reanudar/detener.
- Estado del timer persistido en `localStorage` (`studyhub_timer_state`) para sobrevivir a
  refrescos y normalizado al cargar (`normalizeTimerState`, §6.2); el tiempo se calcula por
  timestamps (no por contadores) para funcionar en background.
- Al completar: sonido (`public/sounds/bell.wav`, salvo que esté desactivado en Configuración ›
  Sonido: `TimerProvider` consulta `isSoundEnabled()` justo antes de sonar) + notificación del
  navegador, que no depende de ese ajuste. `MiniTimer`
  se renderiza en una ventana flotante (Document Picture-in-Picture) con icono propio
  (`app/icons/timer/route.tsx`) y el tiempo restante en el título; sigue abierta al navegar
  por la app y se cierra al cerrar sesión.
- **Pausa activa** (`ActiveBreakModal`, reglas en `lib/active-break.ts`): al completar
  «Trabajo profundo» con 45 min programados o al cerrar la tanda del Pomodoro (cuando toca el
  descanso largo, sean 4 bloques u otro número), `TimerProvider` abre un modal con un ejercicio
  al azar (nunca el mismo dos veces seguidas) y una cuenta atrás. Nunca con el cronómetro, al
  detener antes de tiempo ni si el final se detecta tarde (`late`).
  - Es independiente del reloj: no lo para ni lo arranca, no reemplaza el descanso largo y
    **no se guarda** (no es estudio). Recargar la página la pierde.
  - No se cierra con un clic fuera (`Modal` con `closeOnBackdrop={false}`); Esc y la X equivalen
    a «Omitir». El foco va al contenido y no a un botón: puede abrirse mientras se escribe.
  - La cuenta atrás usa marcas de tiempo y el latido de `lib/tick-worker.ts`. La campana
    respeta `isSoundEnabled()`.
  - **Valoración de concentración:** el contexto entrega `pendingRating` como `null` mientras el
    modal está abierto, así la pregunta (una tarjeta de `/timer`) aparece al cerrarlo.
- **Ejecución en segundo plano:** mientras el reloj corre, `TimerProvider` retiene un Web Lock
  (Chromium no congela ni descarta pestañas con un lock tomado, lo que evita que las
  "pestañas en suspensión" de Edge maten la sesión y la ventana flotante) y el latido sale de
  un Worker (no sufre el recorte de temporizadores de pestañas ocultas). Si aun así el final se
  detecta tarde, la sesión se guarda con la hora real de término (`resolveEnd`), no con la de
  detección.
- **Controles instantáneos e idempotentes:** cada clic (iniciar, pausar, detener…) cambia el
  estado en el acto mediante `commit()`, que escribe `stateRef` de forma síncrona. El guardado
  va después y en segundo plano, y los manejadores ignoran los clics que no aplican (pausar dos
  veces, detener con el reloj parado). Cada tramo lleva un `sessionId` generado al arrancar, que
  viaja como `id` del insert: un guardado repetido no crea otra fila (`SessionModel.create`
  devuelve la existente ante un `23505`). `createSessionAction` no llama a `revalidatePath`,
  porque eso volvía lento "Detener". La ventana flotante es un `createPortal` del mismo árbol, no
  una segunda raíz. El segundero va en un contexto aparte (`useTimerClock()`), y el estado se
  sincroniza entre pestañas con el evento `storage`.
- **Historial** (`SessionHistory`): sesiones completadas con filtros.
- **Estadísticas** (`StudyStats`): tarjetas de resumen, gráfica de barras de minutos por
  día (Recharts), **tabla de tiempo por categoría** (`CategoryBreakdown`) ordenable y
  filtrable por día / semana / mes con comparativa contra el mismo tramo del periodo
  anterior, **mapa de calor de constancia** (`StudyHeatmap`, desde la primera sesión y hasta un año) y **franja horaria + calidad
  percibida** (`StudyPatterns`). `SessionModel.getStats()` calcula minutos de la semana,
  racha (`currentStreak`), categoría top del mes y promedio diario.
- **Alta manual y corrección de sesiones** (`SessionForm`): registrar estudio hecho sin la
  app (`mode: 'manual'`) y editar o eliminar una sesión guardada. Sin esto, una sesión
  inflada por olvidar detener el cronómetro falseaba la racha para siempre.
- **Metas** (`StudyGoals`): racha y progreso de las metas diaria y semanal (semana de domingo a
  sábado, `minutesSinceWeekStart`), en `profiles` (`daily_goal_minutes`, `weekly_goal_minutes`).
  Se editan con `StudyGoalsForm` (el mismo formulario que Configuración) vía
  `updateGoalsAction`, que revalida `/timer`, `/configuracion` y `/dashboard`. Debajo, el
  **ciclo Pomodoro** con «Ajustar» (`PomodoroSettingsForm`, §6.2).

### 8.4 Configuración (`/configuracion`)
- Server Component (`app/(app)/configuracion/page.tsx`) que carga categorías y metas, y
  `components/settings/SettingsClient.tsx`. Índice de secciones arriba y cada sección con su
  ancla (`scroll-mt` para la barra móvil):
  1. **Apariencia** (`#apariencia`): tema claro/oscuro y barra lateral normal/contraída. Usan
     `useTheme()` y `useSidebarState()` (claves `studyhub_theme` y `studyhub_sidebar`), así que
     quedan sincronizados con los controles de la barra. Radios nativos ocultos con estilo de
     control segmentado: flechas y lector de pantalla funcionan sin código propio.
  2. **Categorías** (`#categorias`): el CRUD de siempre (`CategoriesClient`, `components/categories/`,
     Server Actions de `app/(app)/categories/actions.ts`, que revalidan `/configuracion`).
     Constraints de unicidad, longitud y color hex a nivel de base (migración 002).
  3. **Metas de estudio** (`#metas`): `StudyGoalsForm`, con la misma validación
     (`updateGoalsSchema`) y Server Action que en `/timer`.
  4. **Pomodoro** (`#pomodoro`): `PomodoroSettingsForm` con los ajustes del reloj global
     (`useTimer().pomodoro`); al guardar los entrega con `setPomodoro` (§6.2).
  5. **Sonido** (`#sonido`): interruptor (`role="switch"`) del sonido al terminar una sesión
     (`studyhub_sound`, activado por defecto: solo `'off'` lo apaga; `hooks/useSoundPreference.ts`).
  6. **Pausa activa** (`#pausa-activa`): interruptor de la alerta (activada por defecto) y
     duración de 2 a 10 min (5 por defecto). `hooks/useActiveBreakPreference.ts`, clave
     `studyhub_active_break`; reglas en §8.3.
- **`/categories`** solo redirige a `/configuracion#categorias` (`redirect()` en su página, para
  seguir bajo el layout que comprueba la sesión). No romper esa ruta: hay enlaces guardados.
- Accesos: menú de usuario de la barra lateral, pie del panel móvil y Ctrl+K («Ir a Configuración»).

### 8.5 Dashboard (`/dashboard`)
- Vista de resumen general (punto de aterrizaje tras el login): metas, racha, lo que vence
  hoy, última página editada (`/notes/[id]`).
- **Reloj de Colombia** (`ColombiaClock`, `lib/clock.ts`): `HH:MM:SS` en `America/Bogota` sea
  cual sea la zona del dispositivo. No confía en el reloj del dispositivo: pide la hora a
  `/api/time` (`no-store`), corrige la mitad del tiempo de ida y vuelta y aplica ese desfase
  a cada tic; resincroniza cada 10 min y al volver a la pestaña. El tic se alinea al cambio de
  segundo. `useSyncExternalStore` con snapshot de servidor `null` (sin desajuste de
  hidratación) y componente aislado para que el segundero no rerenderice el dashboard.

### 8.6 Perfil (`/profile`)
- `ProfileClient`: avatar de iniciales (`UserAvatar`), nombre (con `react-hook-form` y
  `updateProfileSchema`) y correo (solo lectura). Al guardar, `updateProfileAction` hace
  `revalidatePath('/', 'layout')` porque la barra lateral muestra el nombre y el avatar.

### 8.7 Desarrollo personal (`/desarrollo-personal`)
- Tracker de hábitos `boolean` (sí/no) o `quantity` (meta numérica con unidad), con días
  programados (D L M M J V S) y fecha de inicio. Enlace en la barra lateral antes de «Notas»
  (icono `Sprout`), en la paleta de comandos y como acceso directo del manifest.
- **Tarjetas** «Hoy», «Esta semana», «Este mes», «Este año» con comparación frente al periodo
  anterior.
- **Cuadrícula mensual**: filas = hábitos (con racha actual), columnas = días; los días
  anteriores al inicio están bloqueados y no se navega antes del primer `start_date`. Clic en
  un sí/no alterna; en un cuantitativo abre −/+ y campo numérico, y la celda se rellena en
  proporción. Cada celda es un `button` con `aria-label` completo y `aria-pressed` en los
  sí/no; navegación con flechas. Columna de % mensual y fila de % diario.
- **Gráfica** (barras del % diario + línea de promedio semanal; Semana / Mes / Año) y **mapa
  de calor** anual, con la lógica visual de `StudyHeatmap`.
- Gestión: crear, editar, archivar, restaurar, eliminar (`useConfirm`) y reordenar
  arrastrando.

---

## 9. PWA

- `app/manifest.ts` (Web App Manifest), iconos generados (`app/icon.tsx`, `app/apple-icon.tsx`,
  `app/icons/icon-192`, `app/icons/icon-512`).
- `components/shared/ServiceWorkerRegistrar.tsx` registra el service worker (montado en el
  layout raíz). La app es instalable. Accesos directos del manifest: sesión de estudio,
  agenda, notas y desarrollo personal.
- **Sin conexión:** `public/sw.js` (caché `studyhub-v4`; subir la versión cada vez que cambie
  `offline.html`) sirve `public/offline.html`, que lista la copia que `lib/offline.ts` guarda
  al abrir `/notes`: hasta 50 páginas recientes, **solo su texto** (8000 caracteres). El HTML
  de las rutas autenticadas no se cachea a propósito.

---

## 9.1 Limitaciones conocidas

- **Sin conexión solo hay texto.** La copia local guarda el texto de las páginas (incluido el
  de formas y gráficas, que va en `content_text`), no la tinta, ni los objetos, ni el formato.
  No hay escritura sin conexión.
- **Reconocimiento de escritura a mano** (convertir tinta en texto): fuera del alcance. La
  tinta no se busca; el texto de formas y gráficas sí.
- **Colaboración en tiempo real** sobre una misma página: fuera del alcance. Dos pestañas a la
  vez se combinan por id al guardar (§5.8), pero no se ven en directo.
- **Exportar cuadernos a PDF**: mejora futura.
- **Tablas `folders` y columna `notes.folder_id`**: obsoletas, pendientes de una migración
  que las elimine cuando se confirme el traspaso a cuadernos.
- **Fuentes del sistema** (Arial, Georgia, Times New Roman, Verdana, Courier New) dependen
  del dispositivo: en Android caen en su familia genérica. Roboto y Caveat se sirven siempre.
- **Interlineado de letras grandes** usa `round()` de CSS para ocupar renglones enteros; en
  navegadores sin `round()` (anteriores a 2024) cae a `line-height: normal`.
- **Página por encima de 2 MB** de tinta: funciona, pero se sugiere dividirla.
- **Hoja de 5 × 5 como máximo** (4800 × 6790): a partir de ahí la parte de un trazo que sale
  del borde se guarda pero no se ve (no se recorta ningún dato). El texto con teclado sigue en
  su columna de 960 y no usa el ancho ampliado.
- **Contenido antiguo fuera de los 960:** un trazo que antes salió por el borde derecho sigue
  guardado y oculto; la página se abre con 960 y se ve con «Ampliar a la derecha».
- **Pellizco rápido hacia afuera** en una hoja grande: puede asomar un borde sin pintar durante
  un fotograma, hasta que la ventana de lienzo se recoloca.
- **Pausa activa con varias pestañas:** el modal sale en la pestaña que detecta el final de la
  sesión, que puede no ser la visible.

---

## 10. Convenciones y criterios de calidad

- **TypeScript estricto**, evitar `any`.
- **Server Components por defecto**; `'use client'` solo cuando hay interactividad.
- **Validación con Zod** en formularios, route handlers y Server Actions, **con el esquema
  compartido de `lib/api/schemas.ts`**. Un esquema duplicado en un componente es un bug latente:
  cliente y servidor acaban aceptando cosas distintas.
- Las **escrituras con reglas de negocio** pasan por la capa de modelos (`lib/models/`), vía
  Server Action o route handler. Los flips de estado sin reglas pueden ir directos a Supabase.
  La tabla de §5.5 es la referencia; ante la duda, Server Action.
- Handlers de API: `getAuthContext()` → `parseBody()` → modelo → `ok()` / `errorResponse()`.
  **Nunca devolver al cliente el mensaje crudo de un error de Postgres.**
- **Optimistic updates** en interacciones críticas (drag & drop, toggle de completado).
- **Métricas de estudio solo desde `lib/stats.ts`** (§5.6): sobre `actual_duration_seconds` y
  agrupando días con `localDayKey()`. Toda métrica nueva va acompañada de su test.
- **Métricas de hábitos solo desde `lib/habits.ts`** (§5.7), y la lógica pura de tinta,
  objetos, formato y expresiones en `lib/ink/`, `lib/canvas/`, `lib/editor/` y `lib/math/`,
  con sus tests. Los componentes solo la consumen.
- **Nunca `eval` ni `new Function`** para evaluar entrada del usuario (§5.8).
- Botones táctiles de al menos **44 × 44 px** (`pointer-coarse:` en Tailwind) en las pantallas
  que se usan con lápiz o dedo.
- **`min-w-0` en la cadena de contenedores flex** que envuelve contenido de ancho fijo (la
  hoja de las páginas): sin él el contenedor de scroll crece con el contenido y no desborda.
- **Autoguardado:** nunca un efecto que dependa del estado de guardado; usar `useAutosave`
  (o sus reglas, §5.8) y toasts de error siempre con `id`.
- **RLS activado** en todas las tablas; nunca confiar solo en el filtrado de la aplicación.
- **Sin secretos en el código**: todo por variables de entorno.
- UI theme-aware: usar variables CSS de superficie para que el modo oscuro funcione sin
  ajustes por componente.
- Accesibilidad: labels en inputs, roles ARIA donde aplique, contraste, navegación por teclado.
- Estados de carga y error explícitos en cada fetch; feedback con toasts (`sonner`).

---

## 11. Variables de entorno

Ver `.env.example`:

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here   # solo scripts admin, nunca exponer al cliente
```

---

## 12. Cómo trabajar cambios futuros (guía rápida para Claude Code)

- **Nueva entidad/tabla:** crear migración en `supabase/migrations/NNN_*.sql` (RLS + políticas),
  agregar el tipo en `lib/types.ts`, crear su `XModel` en `lib/models/` (extendiendo
  `BaseModel`) y exportarlo en `index.ts`, y exponer `app/api/<recurso>/route.ts` (+ `[id]`).
- **Nueva pantalla:** página en `app/(app)/<ruta>/page.tsx` (Server Component para el fetch
  inicial) + componente `*Client.tsx` para interactividad; enlazar en `NAV_LINKS` de
  `components/shared/Sidebar.tsx` (o en `USER_LINKS` si va en el menú de usuario), en
  `CommandPalette` y, si procede, en los accesos directos de `app/manifest.ts`; protegerla en
  el `matcher` de `proxy.ts` y en `isProtectedRoute` de `lib/supabase/middleware.ts`. Rutas en
  ASCII y minúsculas (`/configuracion`). Sin alturas fijas de barra: usar `--app-topbar-h` y
  `--sidebar-width`.
- **Fechas:** días con `localDayKey()`, nunca `toISOString().slice(0, 10)`; fechas de
  calendario como `date`, no `timestamptz`. **La semana va de domingo a sábado** y solo la
  decide `startOfLocalWeek()` (§5.7).
- **Acento:** nunca un verde fijo ni `text-white` sobre el acento: `var(--color-primary)` y
  `var(--color-on-primary)`.
- **Claves de `localStorage`** (todas con `try/catch`; ninguna guarda datos que deban
  sobrevivir de verdad, eso va en la base):

  | Clave | Valores | Quién la usa |
  |---|---|---|
  | `studyhub_theme` | `'light'` · `'dark'` | `themeInitScript`, `useTheme()` (barra y Configuración) |
  | `studyhub_sidebar` | `'expanded'` (defecto) · `'collapsed'` | `themeInitScript`, `useSidebarState()` |
  | `studyhub_sound` | `'on'` · `'off'` (ausente = activado) | `useSoundPreference`, `TimerProvider` |
  | `studyhub_active_break` | `{ enabled, minutes }` en JSON (ausente = activada, 5 min) | `useActiveBreakPreference`, `TimerProvider` |
  | `studyhub_timer_state` | `TimerState` en JSON | `TimerProvider` (normalizado con `normalizeTimerState`) |
  | `studyhub_ink_settings` | ajustes del lápiz | `useInkSettings` (§5.8) |
  | `studyhub_notes_panel` | panel lateral de páginas abierto o cerrado | `NoteEditor` |
  | `studyhub_offline_notes` | copia del texto de las páginas | `lib/offline.ts` (§9); se borra al cerrar sesión |
  | `studyhub_install_dismissed` | aviso de instalación descartado | `InstallPrompt` |

  `studyhub_team` (equipo favorito de la versión F1) ya no se usa: `themeInitScript` la borra.
- **Tiptap:** comprobar contra `node_modules` qué trae ya `StarterKit` antes de registrar una
  extensión (en la 3 incluye Link y Underline). Toda extensión nueva va en
  `components/notes/editor/extensions.ts`.
- **Objeto nuevo en las páginas:** añadir su variante a `CanvasObject` (`lib/types.ts`), su
  validación en `normalizeObject` y su texto en `objectsSearchText` (`lib/canvas/objects.ts`),
  su vista en `ObjectView.tsx` y, si se edita, su pestaña en `ObjectToolbar.tsx`. No hace falta
  migración: `note_canvas.objects` es jsonb. Al crearlo o moverlo, la hoja crece con
  `growPage(objectBounds(o))`.
- **Coordenadas de la página:** la columna del texto es `TEXT_COLUMN_WIDTH`; la hoja mide
  `page_width` × `page_height`. Nada que dependa del ancho de la hoja usa una constante fija:
  los límites al insertar (`visibleCenter`, `pointAt`) leen el ancho actual. El tamaño solo
  cambia con las funciones de `lib/ink/page.ts` (crecer, ampliar, recortar, combinar), nunca a
  mano, y una capa de tinta nueva pinta la ventana (`prepareWindow`, `placeCanvas`), no la hoja.
- **Texto de la interfaz:** español con tildes (también en mayúsculas), ¿ ¡, mayúscula solo al
  inicio («Nuevo cuaderno»). El carácter real en el código, nunca entidades HTML.
- **Estilos:** añadir tokens en `@theme` / `:root` / `html[data-theme="dark"]` de `globals.css`;
  reutilizar variables existentes.
- **Operación SOAP nueva:** actualizar `public/studyhub.wsdl` y `StudyHubSoapService.ts`.
- Tras cambios estructurales, **actualizar este documento**.
