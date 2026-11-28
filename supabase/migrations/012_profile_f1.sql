-- ════════════════════════════════════════════════════════════════════
-- 012 · Perfil F1: número de piloto y equipo favorito
-- ════════════════════════════════════════════════════════════════════
--
-- Dos columnas opcionales en `profiles`:
--
-- · racing_number: el número del avatar, del 1 al 99 (null = sin número;
--   el avatar muestra las iniciales).
-- · favorite_team: el equipo cuyo color pasa a ser el acento de la app
--   (null = sin equipo; acento verde por defecto). La lista de slugs debe
--   coincidir con `F1_TEAM_SLUGS` de lib/f1/teams.ts: lo comprueba
--   lib/f1/teams.test.ts leyendo este archivo.
--
-- No borra nada y se puede ejecutar más de una vez.
--
-- Políticas: `profiles_update_own` (migración 001) es
-- `FOR UPDATE USING (auth.uid() = id)`, sin restricción de columnas, así que
-- ya cubre las dos nuevas. No hay GRANT por columnas en `profiles`.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS racing_number smallint,
  ADD COLUMN IF NOT EXISTS favorite_team text;

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_racing_number_range;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_racing_number_range
  CHECK (racing_number IS NULL OR racing_number BETWEEN 1 AND 99);

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_favorite_team_valid;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_favorite_team_valid
  CHECK (
    favorite_team IS NULL OR favorite_team IN (
      'mclaren',
      'ferrari',
      'red-bull',
      'mercedes',
      'aston-martin',
      'alpine',
      'williams',
      'racing-bulls',
      'haas',
      'audi',
      'cadillac'
    )
  );

COMMENT ON COLUMN profiles.racing_number IS 'Número de piloto del avatar (1–99). Null = iniciales.';
COMMENT ON COLUMN profiles.favorite_team IS 'Equipo de F1 favorito; define el color de acento. Null = verde por defecto.';
