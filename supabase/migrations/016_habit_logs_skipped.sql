-- ============================================================
-- StudyHub - Desarrollo personal: días en N/A
-- Ejecutar en el SQL Editor de Supabase después de 015_habits_fresh_start_2027.sql
--
-- `skipped = true` marca un día como N/A para un hábito: día de descanso o
-- imprevisto. Ese día no cuenta para la racha ni para los porcentajes, igual
-- que un día no programado (la regla vive en lib/habits.ts, countsOnDay).
--
-- Un día en N/A no lleva valor: value = 0. El cliente lo valida también
-- (upsertHabitLogSchema en lib/api/schemas.ts).
--
-- Las políticas RLS de habit_logs (010) cubren la columna nueva sin cambios.
--
-- Idempotente: se puede ejecutar dos veces sin error.
-- ============================================================

BEGIN;

ALTER TABLE habit_logs
  ADD COLUMN IF NOT EXISTS skipped boolean NOT NULL DEFAULT false;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'habit_logs_skipped_zero'
  ) THEN
    ALTER TABLE habit_logs
      ADD CONSTRAINT habit_logs_skipped_zero CHECK (NOT skipped OR value = 0);
  END IF;
END $$;

COMMIT;
