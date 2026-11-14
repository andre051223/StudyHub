-- ============================================================
-- StudyHub - Desarrollo personal: tracker de hábitos
-- Ejecutar en el SQL Editor de Supabase después de 009_study_insights.sql
--
-- Dos tablas:
--   · habits      → la definición del hábito (sí/no o con meta numérica,
--                   días programados, fecha de inicio, archivado)
--   · habit_logs  → un registro por hábito y día de calendario
--
-- Las métricas (cumplimiento diario, semanal, mensual, anual y rachas) NO se
-- calculan aquí: viven en lib/habits.ts, con tests, igual que lib/stats.ts.
--
-- Idempotente: se puede ejecutar dos veces sin error ni duplicados.
-- ============================================================

BEGIN;

-- ────────────────────────────────────────────────────────────
-- Tipo del hábito
-- ────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'habit_kind') THEN
    CREATE TYPE habit_kind AS ENUM ('boolean', 'quantity');
  END IF;
END $$;


-- ────────────────────────────────────────────────────────────
-- habits
--
-- start_date es una fecha de calendario LOCAL del usuario. El cliente la
-- envía siempre (calculada con localDayKey()); el DEFAULT es solo un
-- respaldo, y usa la zona de Colombia porque `current_date` en Supabase es
-- UTC: a partir de las 19:00 en Bogotá ya sería el día siguiente.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS habits (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name          text NOT NULL,
  color         text NOT NULL DEFAULT '#67b31f',
  icon          text,
  kind          habit_kind NOT NULL DEFAULT 'boolean',
  target_value  numeric,
  unit          text,
  schedule_days smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
  start_date    date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Bogota')::date),
  archived_at   timestamptz,
  position      integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT habits_name_length
    CHECK (name = trim(name) AND char_length(name) BETWEEN 1 AND 80),
  CONSTRAINT habits_color_hex
    CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  CONSTRAINT habits_icon_length
    CHECK (icon IS NULL OR char_length(icon) BETWEEN 1 AND 40),
  -- Regla cruzada: la meta solo existe en los hábitos cuantitativos.
  CONSTRAINT habits_target_by_kind
    CHECK (
      (kind = 'boolean'  AND target_value IS NULL) OR
      (kind = 'quantity' AND target_value IS NOT NULL AND target_value > 0)
    ),
  CONSTRAINT habits_unit_length
    CHECK (unit IS NULL OR char_length(unit) <= 20),
  -- 0 = domingo … 6 = sábado (igual que Date.getDay()); al menos un día.
  CONSTRAINT habits_schedule_days_valid
    CHECK (
      cardinality(schedule_days) >= 1 AND
      schedule_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[]
    ),
  CONSTRAINT habits_position_non_negative
    CHECK (position >= 0)
);

CREATE INDEX IF NOT EXISTS habits_user_position_idx ON habits(user_id, position);

ALTER TABLE habits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "habits_select_own" ON habits;
DROP POLICY IF EXISTS "habits_insert_own" ON habits;
DROP POLICY IF EXISTS "habits_update_own" ON habits;
DROP POLICY IF EXISTS "habits_delete_own" ON habits;

CREATE POLICY "habits_select_own" ON habits
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "habits_insert_own" ON habits
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "habits_update_own" ON habits
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "habits_delete_own" ON habits
  FOR DELETE USING (auth.uid() = user_id);


-- ────────────────────────────────────────────────────────────
-- habit_logs
--
-- log_date es `date`, nunca timestamptz: un registro pertenece a un día de
-- calendario del usuario, no a un instante. Guardarlo como instante
-- reintroduciría el error de agrupar en UTC.
--
-- UNIQUE (habit_id, log_date) permite el upsert idempotente desde el
-- cliente (marcar el mismo día dos veces no crea dos filas).
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS habit_logs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id   uuid NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  log_date   date NOT NULL,
  value      numeric NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT habit_logs_value_non_negative CHECK (value >= 0),
  CONSTRAINT habit_logs_habit_day_unique UNIQUE (habit_id, log_date)
);

CREATE INDEX IF NOT EXISTS habit_logs_user_date_idx ON habit_logs(user_id, log_date);

DROP TRIGGER IF EXISTS habit_logs_updated_at ON habit_logs;
CREATE TRIGGER habit_logs_updated_at
  BEFORE UPDATE ON habit_logs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE habit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "habit_logs_select_own" ON habit_logs;
DROP POLICY IF EXISTS "habit_logs_insert_own" ON habit_logs;
DROP POLICY IF EXISTS "habit_logs_update_own" ON habit_logs;
DROP POLICY IF EXISTS "habit_logs_delete_own" ON habit_logs;

-- Las escrituras comprueban además que el hábito sea del usuario: sin esto,
-- conociendo el UUID de un hábito ajeno se le podrían colgar registros.
CREATE POLICY "habit_logs_select_own" ON habit_logs
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "habit_logs_insert_own" ON habit_logs
  FOR INSERT WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (SELECT 1 FROM habits h WHERE h.id = habit_id AND h.user_id = auth.uid())
  );
CREATE POLICY "habit_logs_update_own" ON habit_logs
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (SELECT 1 FROM habits h WHERE h.id = habit_id AND h.user_id = auth.uid())
  );
CREATE POLICY "habit_logs_delete_own" ON habit_logs
  FOR DELETE USING (auth.uid() = user_id);

COMMIT;
