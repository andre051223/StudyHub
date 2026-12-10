-- ════════════════════════════════════════════════════════════════════
-- 014 · Retirada del perfil F1
-- ════════════════════════════════════════════════════════════════════
--
-- StudyHub vuelve a un enfoque académico-profesional: se eliminan el número
-- de piloto y el equipo favorito que añadió la migración 012, junto con sus
-- restricciones. La app ya no lee ni escribe estas columnas.
--
-- Borra datos: los números y equipos guardados se pierden. Se puede ejecutar
-- más de una vez.
--
-- Las columnas pomodoro_* de la migración 009 NO se tocan: el modo Pomodoro
-- vuelve a estar disponible y las usa.

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_racing_number_range;
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_favorite_team_valid;

ALTER TABLE profiles
  DROP COLUMN IF EXISTS racing_number,
  DROP COLUMN IF EXISTS favorite_team;
