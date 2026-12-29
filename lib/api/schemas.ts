/**
 * Esquemas de validación de entrada, compartidos por los dos caminos de
 * escritura del proyecto: los route handlers de `app/api/**` y las Server
 * Actions de `app/(app)/**\/actions.ts`.
 *
 * Viven en un solo sitio a propósito. Antes los handlers no validaban nada
 * —hacían `model.create(await req.json())` con el body sin filtrar— mientras
 * los formularios sí tenían su propio esquema Zod, así que cliente y servidor
 * aceptaban cosas distintas. Con un único módulo, endurecer una regla la
 * endurece en ambos caminos a la vez.
 */
import { z } from 'zod';

/** Acepta `YYYY-MM-DD` (input date) y timestamps ISO completos. */
const dateLike = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Fecha inválida.');

export const uuid = z.uuid('Identificador inválido.');

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'El color debe ser un valor hexadecimal válido (#RRGGBB).');

// ─────────────────────────────────────────────────────────────
// Categorías
// ─────────────────────────────────────────────────────────────
export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre debe tener al menos 2 caracteres.')
    .max(40, 'El nombre no puede superar los 40 caracteres.'),
  color: hexColor,
});

export const updateCategorySchema = createCategorySchema.partial();

// ─────────────────────────────────────────────────────────────
// Carpetas (obsoletas)
//
// @deprecated Las carpetas se convirtieron en cuadernos en la migración 011.
// Solo las usa la API obsoleta /api/folders; se eliminarán con la tabla.
// ─────────────────────────────────────────────────────────────
export const createFolderSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre de la carpeta es obligatorio.')
    .max(60, 'El nombre no puede superar los 60 caracteres.'),
  color: hexColor.nullish(),
});

export const updateFolderSchema = createFolderSchema.partial();

// ─────────────────────────────────────────────────────────────
// Cuadrantes de tareas
// ─────────────────────────────────────────────────────────────
export const taskQuadrantSchema = z.enum([
  'urgent_important',
  'not_urgent_important',
  'urgent_not_important',
  'not_urgent_not_important',
]);

// ─────────────────────────────────────────────────────────────
// Cuadernos y secciones (migración 011)
// ─────────────────────────────────────────────────────────────
export const paperTypeSchema = z.enum(['blank', 'ruled', 'grid', 'dotted']);

/** Replica el CHECK notes_paper_spacing_range. */
export const paperSpacingSchema = z
  .number()
  .int()
  .min(16, 'La separación mínima es de 16.')
  .max(64, 'La separación máxima es de 64.');

const notebookName = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio.')
  .max(60, 'El nombre no puede superar los 60 caracteres.');

export const createNotebookSchema = z.object({
  name: notebookName,
  color: hexColor,
  default_paper: paperTypeSchema.optional(),
});

export const updateNotebookSchema = createNotebookSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay nada que actualizar.');

export const createSectionSchema = z.object({
  notebook_id: uuid,
  name: notebookName,
  color: hexColor.optional(),
});

export const updateSectionSchema = z
  .object({ name: notebookName, color: hexColor })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay nada que actualizar.');

export const reorderNotebooksSchema = z.object({
  orderedIds: z.array(uuid).min(1, 'No hay cuadernos que reordenar.').max(200),
});

export const reorderSectionsSchema = z.object({
  notebook_id: uuid,
  orderedIds: z.array(uuid).min(1, 'No hay secciones que reordenar.').max(200),
});

/** Cambio de papel de una página. */
export const updatePaperSchema = z
  .object({ paper_type: paperTypeSchema, paper_spacing: paperSpacingSchema })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay nada que actualizar.');

// ─────────────────────────────────────────────────────────────
// Páginas (notas)
// ─────────────────────────────────────────────────────────────
export const createNoteSchema = z.object({
  title: z.string().max(200, 'El título no puede superar los 200 caracteres.').optional(),
  // Sin sección, la base la asigna a «Notas rápidas › General» (trigger de
  // la migración 011).
  section_id: uuid.optional(),
  paper_type: paperTypeSchema.optional(),
  paper_spacing: paperSpacingSchema.optional(),
  // El documento de Tiptap es un JSON arbitrario; se valida su forma en el
  // editor, no aquí.
  content: z.record(z.string(), z.unknown()).optional(),
  content_text: z.string().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(20, 'Máximo 20 etiquetas.').optional(),
});

export const updateNoteSchema = createNoteSchema.partial();

// ─────────────────────────────────────────────────────────────
// Tareas
// ─────────────────────────────────────────────────────────────
export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'El título de la tarea es obligatorio.')
    .max(200, 'El título no puede superar los 200 caracteres.'),
  description: z.string().max(2000).nullish(),
  quadrant: taskQuadrantSchema,
  deadline: dateLike.nullish(),
  category_id: uuid.nullish(),
  // Estimación opcional (migración 009). El rango replica su CHECK: por
  // debajo de 5 min no vale la pena estimar, y 6000 (100 h) cubre un trabajo
  // de semestre sin dejar pasar un error de tecleo.
  estimated_minutes: z
    .number()
    .int()
    .min(5, 'La estimación debe ser de al menos 5 minutos.')
    .max(6000, 'La estimación no puede superar los 6000 minutos.')
    .nullish(),
});

export const updateTaskSchema = createTaskSchema.partial().extend({
  completed: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

/**
 * Orden completo de un cuadrante. Se envía la lista entera y no un delta:
 * ver `TaskModel.reorder()`.
 */
export const reorderTasksSchema = z.object({
  quadrant: taskQuadrantSchema,
  orderedIds: z
    .array(uuid)
    .min(1, 'No hay tareas que reordenar.')
    .max(500, 'Demasiadas tareas en un solo cuadrante.'),
});

export const createSubtaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'El título de la subtarea es obligatorio.')
    .max(200, 'El título no puede superar los 200 caracteres.'),
});

// ─────────────────────────────────────────────────────────────
// Sesiones de estudio
// ─────────────────────────────────────────────────────────────
export const studyModeSchema = z.enum(['simple', 'stopwatch', 'pomodoro', 'manual']);

/** Calidad percibida de la sesión (migración 009). */
export const focusRatingSchema = z.enum(['focused', 'ok', 'distracted']);

export const createSessionSchema = z.object({
  // Id generado por el reloj al arrancar: hace idempotente el guardado.
  id: uuid.optional(),
  category_id: uuid.nullish(),
  // Tarea sobre la que se estudió (migración 006). Su pertenencia la comprueba
  // la política RLS de study_sessions, no este esquema.
  task_id: uuid.nullish(),
  // Duración *planeada*. Null en cronómetro, donde no existe. El rango de
  // cada modo («Trabajo profundo» 10–45 al crear, bloque de Pomodoro 5–90) lo
  // comprueba SessionModel, que es quien conoce el modo.
  duration_minutes: z.number().int().min(1).max(1440).nullable(),
  actual_duration_seconds: z.number().int().min(0),
  mode: studyModeSchema,
  pomodoro_cycles_completed: z.number().int().min(0).optional(),
  started_at: dateLike,
  completed_at: dateLike.nullish(),
  notes: z.string().max(2000).nullish(),
  focus_rating: focusRatingSchema.nullish(),
});

/**
 * Edición de una sesión ya guardada.
 *
 * Todo es opcional porque hay dos usos muy distintos: corregir una sesión
 * entera desde el historial, y responder solo «¿cómo fue?» al terminar. El
 * modo **no** se puede cambiar: es un hecho sobre cómo se midió el tiempo, no
 * una preferencia, y permitir reescribirlo dejaría el historial sin forma de
 * distinguir lo cronometrado de lo recordado.
 */
export const updateSessionSchema = z
  .object({
    category_id: uuid.nullish(),
    task_id: uuid.nullish(),
    duration_minutes: z.number().int().min(1).max(1440).nullish(),
    actual_duration_seconds: z.number().int().min(0),
    started_at: dateLike,
    completed_at: dateLike.nullish(),
    notes: z.string().max(2000).nullish(),
    focus_rating: focusRatingSchema.nullish(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay nada que actualizar.');

// ─────────────────────────────────────────────────────────────
// Metas de estudio (columnas de `profiles`)
// ─────────────────────────────────────────────────────────────
export const updateGoalsSchema = z.object({
  // Los rangos replican los CHECK de la migración 003.
  daily_goal_minutes: z
    .number()
    .int()
    .min(5, 'La meta diaria debe ser de al menos 5 minutos.')
    .max(480, 'La meta diaria no puede superar los 480 minutos.'),
  weekly_goal_minutes: z
    .number()
    .int()
    .min(30, 'La meta semanal debe ser de al menos 30 minutos.')
    .max(2400, 'La meta semanal no puede superar los 2400 minutos.'),
});

/**
 * Ajustes del ciclo Pomodoro. Los rangos replican el CHECK de la migración
 * 009, incluida la relación entre los dos descansos: un descanso «largo» más
 * corto que el corto haría que el ciclo dejara de tener sentido.
 */
export const updatePomodoroSchema = z
  .object({
    pomodoro_focus_minutes: z
      .number()
      .int()
      .min(5, 'El bloque de foco debe ser de al menos 5 minutos.')
      .max(90, 'El bloque de foco no puede superar los 90 minutos.'),
    pomodoro_break_minutes: z
      .number()
      .int()
      .min(1, 'El descanso corto debe ser de al menos 1 minuto.')
      .max(30, 'El descanso corto no puede superar los 30 minutos.'),
    pomodoro_long_break_minutes: z
      .number()
      .int()
      .min(5, 'El descanso largo debe ser de al menos 5 minutos.')
      .max(60, 'El descanso largo no puede superar los 60 minutos.'),
    pomodoro_cycles_before_long_break: z
      .number()
      .int()
      .min(2, 'Debe haber al menos 2 bloques antes del descanso largo.')
      .max(8, 'No puede haber más de 8 bloques antes del descanso largo.'),
  })
  .refine(
    (v) => v.pomodoro_long_break_minutes >= v.pomodoro_break_minutes,
    'El descanso largo no puede ser más corto que el corto.'
  );

export const updateProfileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, 'El nombre debe tener al menos 2 caracteres.')
    .max(80, 'El nombre no puede superar los 80 caracteres.'),
});

// ─────────────────────────────────────────────────────────────
// Hábitos (migración 010)
// ─────────────────────────────────────────────────────────────

/** Fecha de calendario `YYYY-MM-DD` que existe de verdad (no 2026-02-30). */
export const dayKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida.')
  .refine((s) => {
    const [y, m, d] = s.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  }, 'Fecha inválida.');

export const habitKindSchema = z.enum(['boolean', 'quantity']);

/** Tope común para metas y valores: atrapa errores de tecleo. */
const HABIT_MAX_VALUE = 100000;

const habitFields = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre del hábito es obligatorio.')
    .max(80, 'El nombre no puede superar los 80 caracteres.'),
  color: hexColor,
  icon: z.string().trim().min(1).max(40).nullish(),
  kind: habitKindSchema,
  target_value: z
    .number('La meta debe ser un número.')
    .positive('La meta debe ser mayor que 0.')
    .max(HABIT_MAX_VALUE, 'La meta es demasiado grande.')
    .nullish(),
  unit: z.string().trim().max(20, 'La unidad no puede superar los 20 caracteres.').nullish(),
  schedule_days: z
    .array(z.number().int().min(0).max(6))
    .min(1, 'Elige al menos un día.')
    .max(7)
    // Sin duplicados y en orden, para que dos hábitos iguales se guarden igual.
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
  start_date: dayKeySchema,
});

/**
 * Regla cruzada que replica el CHECK `habits_target_by_kind`: la meta es
 * obligatoria en los hábitos cuantitativos y no existe en los de sí/no.
 */
function habitKindRule(
  v: { kind?: 'boolean' | 'quantity'; target_value?: number | null },
  ctx: z.RefinementCtx
) {
  if (v.kind === 'quantity' && (v.target_value === null || v.target_value === undefined)) {
    ctx.addIssue({
      code: 'custom',
      path: ['target_value'],
      message: 'Indica la meta del hábito cuantitativo.',
    });
  }
  if (v.kind === 'boolean' && v.target_value !== null && v.target_value !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['target_value'],
      message: 'Un hábito de sí o no no lleva meta.',
    });
  }
}

export const createHabitSchema = habitFields.superRefine(habitKindRule);

/**
 * Edición parcial (PATCH). Si cambia el tipo, la regla cruzada se comprueba
 * con lo que llega; lo que no llega lo protege el CHECK de la base.
 */
export const updateHabitSchema = habitFields
  .partial()
  .superRefine(habitKindRule)
  .refine((v) => Object.keys(v).length > 0, 'No hay nada que actualizar.');

export const reorderHabitsSchema = z.object({
  orderedIds: z
    .array(uuid)
    .min(1, 'No hay hábitos que reordenar.')
    .max(200, 'Demasiados hábitos.'),
});

/**
 * Marcar un día. Va directo a Supabase con upsert sobre (habit_id, log_date).
 * `skipped` es el N/A; replica el CHECK `habit_logs_skipped_zero`: un día en
 * N/A guarda valor 0.
 */
export const upsertHabitLogSchema = z
  .object({
    habit_id: uuid,
    log_date: dayKeySchema,
    value: z
      .number('El valor debe ser un número.')
      .min(0, 'El valor no puede ser negativo.')
      .max(HABIT_MAX_VALUE, 'El valor es demasiado grande.'),
    skipped: z.boolean().default(false),
  })
  .refine((log) => !log.skipped || log.value === 0, {
    message: 'Un día en N/A no lleva valor.',
    path: ['value'],
  });

// ─────────────────────────────────────────────────────────────
// Búsqueda global
// ─────────────────────────────────────────────────────────────
export const searchSchema = z.object({
  // El término va como parámetro de la función SQL, nunca concatenado en la
  // consulta (ver 007_global_search.sql). El tope de longitud es solo para no
  // enviar un texto absurdo al servidor.
  q: z.string().trim().max(120, 'La búsqueda es demasiado larga.'),
  limit: z.number().int().min(1).max(50).optional(),
});
