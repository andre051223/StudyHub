-- ============================================================
-- StudyHub - Desarrollo personal: «borrón y cuenta nueva» de 2027
-- Ejecutar en el SQL Editor de Supabase después de 014_remove_profile_f1.sql
--
-- El lunes 28/12/2026 pasa a ser el primer día del año de hábitos 2027
-- (HABIT_YEAR_STARTS en lib/habits.ts): enero de 2027 va del 28/12/2026 al
-- 31/01/2027. Esta migración deja los datos a juego:
--
--   · borra los registros de hábitos anteriores al 28/12/2026;
--   · mueve al 28/12/2026 el inicio de los hábitos que empezaban antes, para
--     que los días de 2026 no cuenten como incumplidos, las rachas vuelvan a
--     cero y el tracker no deje retroceder a 2026.
--
-- Los hábitos (nombre, color, meta, días) se conservan. Los registros del
-- 28/12/2026 en adelante también: ya son de 2027.
--
-- Idempotente: se puede ejecutar dos veces sin error.
-- ============================================================

BEGIN;

DELETE FROM habit_logs
WHERE log_date < DATE '2026-12-28';

UPDATE habits
SET start_date = DATE '2026-12-28'
WHERE start_date < DATE '2026-12-28';

COMMIT;
