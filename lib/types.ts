export interface Profile {
  id: string;
  full_name: string;
  avatar_url: string | null;
  created_at: string;
  daily_goal_minutes: number;
  weekly_goal_minutes: number;
  /** Ajustes del ciclo Pomodoro (migración 009). */
  pomodoro_focus_minutes: number;
  pomodoro_break_minutes: number;
  pomodoro_long_break_minutes: number;
  pomodoro_cycles_before_long_break: number;
}

/** Los cuatro números que definen un ciclo Pomodoro, ya en camelCase. */
export interface PomodoroSettings {
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLongBreak: number;
}

export const DEFAULT_POMODORO: PomodoroSettings = {
  focusMinutes: 25,
  breakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLongBreak: 4,
};

/**
 * @deprecated Las carpetas se convirtieron en cuadernos (migración 011). La
 * tabla se conserva hasta confirmar el traspaso; usar `Notebook`.
 */
export interface Folder {
  id: string;
  user_id: string;
  name: string;
  color: string | null;
  created_at: string;
  note_count?: number;
}

export interface Note {
  id: string;
  user_id: string;
  /** Sección a la que pertenece la página (migración 011). */
  section_id: string;
  /** @deprecated Columna anterior a los cuadernos; ya no se lee ni se escribe. */
  folder_id?: string | null;
  title: string;
  content: Record<string, unknown>;
  content_text: string;
  tags: string[];
  paper_type: PaperType;
  /** Separación de renglones o cuadros, en px lógicos (16–64). */
  paper_spacing: number;
  /** Orden dentro de la sección. */
  position: number;
  created_at: string;
  updated_at: string;
}

export type TaskQuadrant =
  | 'urgent_important'
  | 'not_urgent_important'
  | 'urgent_not_important'
  | 'not_urgent_not_important';

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  quadrant: TaskQuadrant;
  deadline: string | null;
  category_id: string | null;
  completed: boolean;
  position: number;
  created_at: string;
  completed_at: string | null;
  /**
   * Tiempo que el usuario cree que le llevará la tarea (migración 009). Es
   * opcional: sin estimación, `studied_seconds` es un dato sin veredicto.
   */
  estimated_minutes: number | null;
  subtasks?: Subtask[];
  category?: Category;
  /**
   * Segundos de estudio acumulados sobre esta tarea. No es una columna: se
   * agrega desde study_sessions al cargar la pantalla (ver SessionModel).
   */
  studied_seconds?: number;
}

/**
 * Lo mínimo que necesitan el selector de tareas del temporizador y el
 * formulario de sesión. Vive aquí y no en el componente porque lo comparten
 * tres archivos, y hacer que uno lo importara de otro creaba un ciclo.
 */
export interface OpenTask {
  id: string;
  title: string;
  quadrant: TaskQuadrant;
  category_id: string | null;
  estimated_minutes: number | null;
  /** Segundos ya estudiados sobre la tarea, agregados desde study_sessions. */
  studied_seconds: number;
}

export interface Subtask {
  id: string;
  task_id: string;
  title: string;
  completed: boolean;
  position: number;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  color: string;
  created_at: string;
}

/**
 * Cómo se midió la sesión.
 *
 * `manual` (migración 009) es la que no se midió: la escribió el usuario
 * después de estudiar sin la app. Se distingue de `simple` a propósito, para
 * que el historial no presente como cronometrado lo que es recordado.
 */
/**
 * Modo de una sesión guardada. `simple` es «Trabajo profundo» en la interfaz
 * (el valor interno no cambia).
 */
export type StudyMode = 'simple' | 'stopwatch' | 'pomodoro' | 'manual';

/** Modos que puede cronometrar el reloj (todos menos el registro manual). */
export type TimerMode = Extract<StudyMode, 'simple' | 'stopwatch' | 'pomodoro'>;

/** Calidad percibida de la sesión, contestada al terminarla (migración 009). */
export type FocusRating = 'focused' | 'ok' | 'distracted';

/** Fase del ciclo Pomodoro. Solo `focus` cuenta como tiempo estudiado. */
export type PomodoroPhase = 'focus' | 'break' | 'long_break';

export interface StudySession {
  id: string;
  user_id: string;
  category_id: string | null;
  /** Tarea sobre la que se estudió, si se eligió una (migración 006). */
  task_id: string | null;
  /**
   * Duración *planeada* de la sesión. Es null en modo cronómetro, que cuenta
   * hacia arriba sin meta. Para saber cuánto se estudió de verdad usa
   * `actual_duration_seconds` (ver lib/stats.ts).
   */
  duration_minutes: number | null;
  actual_duration_seconds: number;
  mode: StudyMode;
  pomodoro_cycles_completed: number;
  started_at: string;
  completed_at: string | null;
  notes: string | null;
  /** Cómo fue la sesión, si el usuario la calificó (migración 009). */
  focus_rating: FocusRating | null;
  category?: Category;
  task?: { id: string; title: string } | null;
}

export interface TimerState {
  isRunning: boolean;
  isPaused: boolean;
  mode: TimerMode;
  /**
   * Duración de «Trabajo profundo», 10–45 min. En Pomodoro la duración la
   * decide la fase (ver `phaseMinutes` en lib/timer.ts).
   */
  durationMinutes: number;
  categoryId: string | null;
  /** Tarea sobre la que se estudia. Null = sesión suelta. */
  taskId: string | null;
  startedAt: number | null;
  pausedAt: number | null;
  totalPausedMs: number;
  sessionId: string | null;
  /**
   * Fase en curso del ciclo Pomodoro. Irrelevante en los otros modos, pero se
   * guarda siempre para no tener que estrechar el tipo en cada lectura.
   */
  phase: PomodoroPhase;
  /** Pomodoros de foco completados en la tanda actual. */
  cyclesDone: number;
}

// ─────────────────────────────────────────────────────────────
// Desarrollo personal (migración 010)
// ─────────────────────────────────────────────────────────────

/** `boolean` = sí/no; `quantity` = meta numérica (vasos, minutos, páginas…). */
export type HabitKind = 'boolean' | 'quantity';

export interface Habit {
  id: string;
  user_id: string;
  name: string;
  color: string;
  /** Nombre de un icono de lucide (ver components/habits/habitIcons.ts). */
  icon: string | null;
  kind: HabitKind;
  /** Obligatorio y > 0 en `quantity`; null en `boolean` (CHECK de la base). */
  target_value: number | null;
  unit: string | null;
  /** Días programados: 0 = domingo … 6 = sábado, como Date.getDay(). */
  schedule_days: number[];
  /** Fecha de calendario local `YYYY-MM-DD`. */
  start_date: string;
  /** Null = activo. Archivar conserva el historial. */
  archived_at: string | null;
  position: number;
  created_at: string;
}

export interface HabitLog {
  id: string;
  habit_id: string;
  user_id: string;
  /** Día de calendario local `YYYY-MM-DD`, nunca un instante. */
  log_date: string;
  /** En hábitos `boolean`: 1 cumplido, 0 no. Siempre 0 si `skipped`. */
  value: number;
  /** N/A: día de descanso o imprevisto; no cuenta para rachas ni porcentajes (migración 016). */
  skipped: boolean;
  created_at: string;
  updated_at: string;
}

// ─────────────────────────────────────────────────────────────
// Cuadernos (migración 011): Cuaderno → Sección → Página (`Note`)
// ─────────────────────────────────────────────────────────────

export type PaperType = 'blank' | 'ruled' | 'grid' | 'dotted';

export interface Notebook {
  id: string;
  user_id: string;
  name: string;
  color: string;
  default_paper: PaperType;
  position: number;
  /** «Notas rápidas»: donde caen las páginas creadas sin sección. */
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface NotebookSection {
  id: string;
  notebook_id: string;
  user_id: string;
  name: string;
  color: string;
  position: number;
  created_at: string;
}

/** Cuaderno con sus contadores, para la cuadrícula de /notes. */
export interface NotebookWithStats extends Notebook {
  section_count: number;
  page_count: number;
  /** Última edición de cualquiera de sus páginas (o del cuaderno). */
  last_edited_at: string;
}

/** Herramienta con la que se dibujó un trazo (Fase 4). */
export type InkTool = 'pen' | 'pencil' | 'calligraphy' | 'marker' | 'highlighter';

/**
 * Trazo de tinta. `points` va aplanado `[x, y, presión, x, y, presión, …]`
 * en coordenadas lógicas de la página y redondeado a 1 decimal.
 */
export interface InkStroke {
  id: string;
  tool: InkTool;
  color: string;
  size: number;
  opacity: number;
  points: number[];
}

export type ShapeKind =
  | 'line'
  | 'arrow'
  | 'rect'
  | 'rounded-rect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'callout';

export type LineStyle = 'solid' | 'dashed' | 'dotted';

export interface ShapeData {
  kind: ShapeKind;
  stroke: string;
  /** null = sin relleno. */
  fill: string | null;
  strokeWidth: number;
  lineStyle: LineStyle;
  /** Texto interior (vacío si no tiene). */
  text: string;
  textColor: string;
}

export type ChartType = 'bar' | 'line' | 'pie';

export interface ChartData {
  chartType: ChartType;
  title: string;
  /** Series (1 a 3): nombre y color. La circular usa solo la primera. */
  series: { name: string; color: string }[];
  /** Filas de la tabla (hasta 12): etiqueta y un valor por serie. */
  rows: { label: string; values: number[] }[];
  showLegend: boolean;
}

export interface CartesianData {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  /** Separación de la cuadrícula en unidades de cada eje. */
  xStep: number;
  yStep: number;
  showGrid: boolean;
  /** Funciones y = f(x) dibujadas sobre el plano (0 a 4). */
  functions: { expression: string; color: string }[];
}

/** Imagen pegada o insertada en la hoja: flota sobre el texto, se mueve y se redimensiona. */
export interface ImageData {
  /** URL pública (almacenamiento `notes-images` o web) o, sin conexión, `data:image/…`. */
  src: string;
  alt: string;
  /** Tamaño original en píxeles, para volver a la proporción de la imagen. */
  naturalWidth: number;
  naturalHeight: number;
}

interface CanvasObjectBase {
  id: string;
  /** Caja sin rotar, en coordenadas lógicas de la página. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Grados, en sentido horario, alrededor del centro de la caja. */
  rotation: number;
}

/**
 * Objeto insertado en la página (Fase 6), guardado en `note_canvas.objects`.
 * Las líneas y flechas tienen `height = 0`: son un segmento horizontal de
 * longitud `width` girado `rotation` grados.
 */
export type CanvasObject =
  | (CanvasObjectBase & { type: 'shape'; data: ShapeData })
  | (CanvasObjectBase & { type: 'chart'; data: ChartData })
  | (CanvasObjectBase & { type: 'cartesian'; data: CartesianData })
  | (CanvasObjectBase & { type: 'image'; data: ImageData });

export type CanvasObjectType = CanvasObject['type'];

/** Tinta y objetos de una página, separados de `notes` (migración 011). */
export interface NoteCanvas {
  note_id: string;
  user_id: string;
  strokes: InkStroke[];
  objects: CanvasObject[];
  page_height: number;
  /** Ancho lógico de la hoja, 960–4800 (migración 013). La columna del texto mide siempre 960. */
  page_width: number;
  /** Sube en cada guardado; detecta escrituras concurrentes entre pestañas. */
  version: number;
  updated_at: string;
}
