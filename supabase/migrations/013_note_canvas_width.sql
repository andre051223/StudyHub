-- ════════════════════════════════════════════════════════════════════
-- 013 · Ancho de la hoja en note_canvas
-- ════════════════════════════════════════════════════════════════════
--
-- Las páginas crecen también hacia la derecha. `page_width` es el ancho
-- lógico de la hoja: 960 (la columna del texto con teclado, el ancho de
-- siempre) hasta 4800 (5 hojas). Las filas existentes quedan en 960, así
-- que todas las páginas se abren igual que antes.
--
-- · El CHECK de `page_height` (400–100000) NO cambia: hay páginas más altas
--   que el nuevo límite de la interfaz (6790) y no se recortan.
-- · No borra ni modifica datos y se puede ejecutar más de una vez.
--
-- Políticas: las de `note_canvas` (migración 011) son por fila
-- (`auth.uid() = user_id` y la nota del usuario), sin restricción de
-- columnas, así que ya cubren la columna nueva. No hay GRANT por columnas.
--
-- IMPORTANTE: ejecutar ANTES de desplegar el código que escribe
-- `page_width`; sin la columna, el guardado de la tinta fallaría.

ALTER TABLE note_canvas
  ADD COLUMN IF NOT EXISTS page_width integer NOT NULL DEFAULT 960;

ALTER TABLE note_canvas DROP CONSTRAINT IF EXISTS note_canvas_page_width_range;
ALTER TABLE note_canvas
  ADD CONSTRAINT note_canvas_page_width_range
  CHECK (page_width BETWEEN 960 AND 4800);

-- ────────────────────────────────────────────────────────────
-- Comprobación sugerida tras ejecutar (no modifica nada):
--
--   SELECT count(*) AS paginas,
--          count(*) FILTER (WHERE page_width = 960) AS con_ancho_960,
--          count(*) FILTER (WHERE page_height > 6790) AS mas_altas_que_el_limite
--   FROM note_canvas;
