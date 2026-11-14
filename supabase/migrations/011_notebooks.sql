-- ============================================================
-- StudyHub - Notas: de carpetas a cuadernos
-- Ejecutar en el SQL Editor de Supabase después de 010_habits.sql
--
-- Jerarquía tipo OneNote: Cuaderno → Sección → Página. Una página sigue
-- siendo una fila de `notes`, así que los enlaces /notes/[noteId], la última
-- nota del dashboard, la búsqueda global (search_everything) y la copia sin
-- conexión no cambian.
--
-- Qué hace, en orden:
--   1. Tipos y tablas nuevas: notebooks, notebook_sections, note_canvas.
--   2. Columnas nuevas en notes: section_id, paper_type, paper_spacing,
--      position.
--   3. Traspaso SIN PÉRDIDA:
--        · cada carpeta → un cuaderno con su nombre y color + sección
--          «General», y sus notas pasan a esa sección;
--        · las notas sin carpeta → cuaderno «Notas rápidas» › «General»,
--          creado solo para los usuarios que tienen notas sueltas.
--   4. notes.section_id pasa a NOT NULL.
--   5. RLS granular en todo, comprobando además la pertenencia del padre.
--
-- NO borra la tabla `folders` ni la columna `notes.folder_id`: quedan
-- obsoletas y se eliminarán en una migración posterior.
--
-- Idempotente: todo va protegido con comprobaciones de existencia, así que
-- ejecutarla otra vez no duplica cuadernos. Va en una transacción: si algo
-- falla, no se aplica nada.
-- ============================================================

BEGIN;

-- ────────────────────────────────────────────────────────────
-- 1. Tipo de papel
-- ────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'paper_type') THEN
    CREATE TYPE paper_type AS ENUM ('blank', 'ruled', 'grid', 'dotted');
  END IF;
END $$;


-- ────────────────────────────────────────────────────────────
-- 2. notebooks
--
-- is_default marca el cuaderno «Notas rápidas»: es donde caen las páginas
-- creadas sin sección (ver el trigger del final). Como mucho uno por usuario.
--
-- legacy_folder_id enlaza el cuaderno con la carpeta de la que salió. Es lo
-- que hace idempotente el traspaso aunque haya dos carpetas con el mismo
-- nombre. Se elimina junto con `folders` en la migración posterior.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notebooks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name             text NOT NULL,
  color            text NOT NULL DEFAULT '#67b31f',
  default_paper    paper_type NOT NULL DEFAULT 'ruled',
  position         integer NOT NULL DEFAULT 0,
  is_default       boolean NOT NULL DEFAULT false,
  legacy_folder_id uuid UNIQUE REFERENCES folders(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT notebooks_name_length CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  CONSTRAINT notebooks_color_hex CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  CONSTRAINT notebooks_position_non_negative CHECK (position >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS notebooks_one_default_per_user
  ON notebooks(user_id) WHERE is_default;
CREATE INDEX IF NOT EXISTS notebooks_user_position_idx ON notebooks(user_id, position);

DROP TRIGGER IF EXISTS notebooks_updated_at ON notebooks;
CREATE TRIGGER notebooks_updated_at
  BEFORE UPDATE ON notebooks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ────────────────────────────────────────────────────────────
-- 3. notebook_sections
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notebook_sections (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name        text NOT NULL,
  color       text NOT NULL DEFAULT '#67b31f',
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT notebook_sections_name_length CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  CONSTRAINT notebook_sections_color_hex CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  CONSTRAINT notebook_sections_position_non_negative CHECK (position >= 0)
);

CREATE INDEX IF NOT EXISTS notebook_sections_notebook_position_idx
  ON notebook_sections(notebook_id, position);


-- ────────────────────────────────────────────────────────────
-- 4. Columnas nuevas en notes
-- ────────────────────────────────────────────────────────────
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS section_id uuid REFERENCES notebook_sections(id) ON DELETE CASCADE;
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS paper_type paper_type NOT NULL DEFAULT 'ruled';
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS paper_spacing smallint NOT NULL DEFAULT 32;
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;

ALTER TABLE notes DROP CONSTRAINT IF EXISTS notes_paper_spacing_range;
ALTER TABLE notes
  ADD CONSTRAINT notes_paper_spacing_range CHECK (paper_spacing BETWEEN 16 AND 64);

ALTER TABLE notes DROP CONSTRAINT IF EXISTS notes_position_non_negative;
ALTER TABLE notes
  ADD CONSTRAINT notes_position_non_negative CHECK (position >= 0);

CREATE INDEX IF NOT EXISTS notes_section_position_idx ON notes(section_id, position);


-- ────────────────────────────────────────────────────────────
-- 5. note_canvas: tinta y objetos de cada página
--
-- Separado de `notes` para que los listados y la búsqueda no carguen trazos
-- pesados. `version` permite detectar que otra pestaña guardó antes.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS note_canvas (
  note_id     uuid PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  strokes     jsonb NOT NULL DEFAULT '[]',
  objects     jsonb NOT NULL DEFAULT '[]',
  page_height integer NOT NULL DEFAULT 1358,
  version     integer NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT note_canvas_strokes_array CHECK (jsonb_typeof(strokes) = 'array'),
  CONSTRAINT note_canvas_objects_array CHECK (jsonb_typeof(objects) = 'array'),
  CONSTRAINT note_canvas_page_height_range CHECK (page_height BETWEEN 400 AND 100000),
  CONSTRAINT note_canvas_version_non_negative CHECK (version >= 0)
);

DROP TRIGGER IF EXISTS note_canvas_updated_at ON note_canvas;
CREATE TRIGGER note_canvas_updated_at
  BEFORE UPDATE ON note_canvas
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ────────────────────────────────────────────────────────────
-- 6. Sección por defecto («Notas rápidas › General»)
--
-- Devuelve la primera sección del cuaderno por defecto del usuario y crea
-- lo que falte. La usan:
--   · el trigger de abajo, para cualquier página que llegue sin sección
--     (el sembrado de handle_new_user en 008, clientes antiguos, la API);
--   · NotebookModel.ensureDefaultNotebook(), para usuarios nuevos;
--   · el propio traspaso de esta migración, para las notas sin carpeta.
--
-- SECURITY INVOKER: corre con los permisos de quien llama, así que RLS
-- sigue protegiendo los datos. El candado consultivo evita que dos inserts
-- simultáneos creen dos «Notas rápidas».
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION studyhub_default_section(p_user uuid)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  v_notebook uuid;
  v_section  uuid;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('studyhub_default_notebook:' || p_user::text));

  SELECT id INTO v_notebook FROM notebooks WHERE user_id = p_user AND is_default;
  IF v_notebook IS NULL THEN
    INSERT INTO notebooks (user_id, name, color, is_default, position)
    VALUES (
      p_user, 'Notas rápidas', '#67b31f', true,
      (SELECT count(*) FROM notebooks WHERE user_id = p_user)
    )
    RETURNING id INTO v_notebook;
  END IF;

  SELECT id INTO v_section
  FROM notebook_sections
  WHERE notebook_id = v_notebook
  ORDER BY position, created_at
  LIMIT 1;

  IF v_section IS NULL THEN
    INSERT INTO notebook_sections (notebook_id, user_id, name, color, position)
    VALUES (v_notebook, p_user, 'General', '#67b31f', 0)
    RETURNING id INTO v_section;
  END IF;

  RETURN v_section;
END;
$fn$;

REVOKE ALL ON FUNCTION studyhub_default_section(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION studyhub_default_section(uuid) TO authenticated, service_role;


-- ────────────────────────────────────────────────────────────
-- 7. Traspaso de datos
--
-- El trigger de updated_at de notes se desactiva mientras tanto: asignar
-- section_id y position no es editar la nota, y sin esto todas las notas
-- aparecerían como «editadas hoy» (y la última nota del dashboard cambiaría).
-- ────────────────────────────────────────────────────────────
ALTER TABLE notes DISABLE TRIGGER notes_updated_at;

-- Notas que se traspasan en esta ejecución. Solo a ellas se les calcula
-- `position`, para no deshacer el orden manual si la migración se repite.
CREATE TEMP TABLE _notes_to_migrate ON COMMIT DROP AS
  SELECT id FROM notes WHERE section_id IS NULL;

-- 7.1 Cada carpeta → un cuaderno (mismo nombre y color).
INSERT INTO notebooks (user_id, name, color, legacy_folder_id, position, created_at)
SELECT
  f.user_id,
  COALESCE(NULLIF(left(trim(f.name), 60), ''), 'Cuaderno'),
  CASE WHEN f.color ~ '^#[0-9a-fA-F]{6}$' THEN f.color ELSE '#67b31f' END,
  f.id,
  (row_number() OVER (PARTITION BY f.user_id ORDER BY f.name, f.created_at) - 1)::int,
  f.created_at
FROM folders f
WHERE NOT EXISTS (SELECT 1 FROM notebooks nb WHERE nb.legacy_folder_id = f.id);

-- 7.2 Sección «General» en los cuadernos que vienen de una carpeta y aún no
--     tienen ninguna.
INSERT INTO notebook_sections (notebook_id, user_id, name, color, position)
SELECT nb.id, nb.user_id, 'General', nb.color, 0
FROM notebooks nb
WHERE nb.legacy_folder_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM notebook_sections s WHERE s.notebook_id = nb.id);

-- 7.3 Las notas de cada carpeta pasan a la primera sección de su cuaderno.
UPDATE notes n
SET section_id = s.id
FROM notebooks nb
CROSS JOIN LATERAL (
  SELECT id FROM notebook_sections
  WHERE notebook_id = nb.id
  ORDER BY position, created_at
  LIMIT 1
) s
WHERE n.section_id IS NULL
  AND n.folder_id IS NOT NULL
  AND nb.legacy_folder_id = n.folder_id;

-- 7.4 Las notas sin carpeta (la antigua bandeja de entrada) pasan a
--     «Notas rápidas › General». La función crea el cuaderno solo para los
--     usuarios que lo necesitan, y una sola vez por usuario.
UPDATE notes
SET section_id = studyhub_default_section(user_id)
WHERE section_id IS NULL;

-- 7.5 Orden de las páginas dentro de cada sección: la más reciente primero,
--     como se veían en la lista de notas.
WITH ranked AS (
  SELECT
    n.id,
    (row_number() OVER (PARTITION BY n.section_id ORDER BY n.updated_at DESC) - 1)::int AS pos
  FROM notes n
  JOIN _notes_to_migrate m ON m.id = n.id
)
UPDATE notes n
SET position = r.pos
FROM ranked r
WHERE r.id = n.id;

ALTER TABLE notes ENABLE TRIGGER notes_updated_at;

-- 7.6 A partir de aquí toda página pertenece a una sección.
ALTER TABLE notes ALTER COLUMN section_id SET NOT NULL;


-- ────────────────────────────────────────────────────────────
-- 8. Páginas creadas sin sección
--
-- BEFORE INSERT: si llega una nota sin section_id, se le asigna la sección
-- por defecto del usuario. Sin esto, el sembrado de la nota de bienvenida
-- en handle_new_user (migración 008) fallaría con la columna NOT NULL, y con
-- él las categorías de arranque, que van en el mismo bloque.
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION notes_assign_default_section()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  IF NEW.section_id IS NULL THEN
    NEW.section_id := studyhub_default_section(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS notes_default_section ON notes;
CREATE TRIGGER notes_default_section
  BEFORE INSERT ON notes
  FOR EACH ROW EXECUTE FUNCTION notes_assign_default_section();


-- ────────────────────────────────────────────────────────────
-- 9. RLS
--
-- Igual que en 005: políticas por operación y WITH CHECK en las escrituras.
-- Las tablas hijas comprueban además que el padre sea del usuario: sin esto,
-- conociendo el UUID de una sección ajena se le podría colgar una página.
-- ────────────────────────────────────────────────────────────

-- notebooks
ALTER TABLE notebooks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notebooks_select_own" ON notebooks;
DROP POLICY IF EXISTS "notebooks_insert_own" ON notebooks;
DROP POLICY IF EXISTS "notebooks_update_own" ON notebooks;
DROP POLICY IF EXISTS "notebooks_delete_own" ON notebooks;
CREATE POLICY "notebooks_select_own" ON notebooks
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "notebooks_insert_own" ON notebooks
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "notebooks_update_own" ON notebooks
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "notebooks_delete_own" ON notebooks
  FOR DELETE USING (auth.uid() = user_id);

-- notebook_sections
ALTER TABLE notebook_sections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notebook_sections_select_own" ON notebook_sections;
DROP POLICY IF EXISTS "notebook_sections_insert_own" ON notebook_sections;
DROP POLICY IF EXISTS "notebook_sections_update_own" ON notebook_sections;
DROP POLICY IF EXISTS "notebook_sections_delete_own" ON notebook_sections;
CREATE POLICY "notebook_sections_select_own" ON notebook_sections
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "notebook_sections_insert_own" ON notebook_sections
  FOR INSERT WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (SELECT 1 FROM notebooks nb WHERE nb.id = notebook_id AND nb.user_id = auth.uid())
  );
CREATE POLICY "notebook_sections_update_own" ON notebook_sections
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (SELECT 1 FROM notebooks nb WHERE nb.id = notebook_id AND nb.user_id = auth.uid())
  );
CREATE POLICY "notebook_sections_delete_own" ON notebook_sections
  FOR DELETE USING (auth.uid() = user_id);

-- notes: se rehacen INSERT y UPDATE para comprobar la sección.
DROP POLICY IF EXISTS "notes_insert_own" ON notes;
DROP POLICY IF EXISTS "notes_update_own" ON notes;
CREATE POLICY "notes_insert_own" ON notes
  FOR INSERT WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (SELECT 1 FROM notebook_sections s WHERE s.id = section_id AND s.user_id = auth.uid())
  );
CREATE POLICY "notes_update_own" ON notes
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (SELECT 1 FROM notebook_sections s WHERE s.id = section_id AND s.user_id = auth.uid())
  );

-- note_canvas
ALTER TABLE note_canvas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "note_canvas_select_own" ON note_canvas;
DROP POLICY IF EXISTS "note_canvas_insert_own" ON note_canvas;
DROP POLICY IF EXISTS "note_canvas_update_own" ON note_canvas;
DROP POLICY IF EXISTS "note_canvas_delete_own" ON note_canvas;
CREATE POLICY "note_canvas_select_own" ON note_canvas
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "note_canvas_insert_own" ON note_canvas
  FOR INSERT WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (SELECT 1 FROM notes n WHERE n.id = note_id AND n.user_id = auth.uid())
  );
CREATE POLICY "note_canvas_update_own" ON note_canvas
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (SELECT 1 FROM notes n WHERE n.id = note_id AND n.user_id = auth.uid())
  );
CREATE POLICY "note_canvas_delete_own" ON note_canvas
  FOR DELETE USING (auth.uid() = user_id);

COMMIT;

-- ────────────────────────────────────────────────────────────
-- Comprobación sugerida tras ejecutar (no modifica nada):
--
--   SELECT count(*) AS notas, count(section_id) AS con_seccion FROM notes;
--   SELECT nb.name, count(n.id) AS paginas
--   FROM notebooks nb
--   JOIN notebook_sections s ON s.notebook_id = nb.id
--   LEFT JOIN notes n ON n.section_id = s.id
--   GROUP BY nb.name ORDER BY nb.name;
-- ────────────────────────────────────────────────────────────
