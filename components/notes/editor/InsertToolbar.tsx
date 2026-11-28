'use client';

import { useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import {
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Code2,
  Columns3,
  Image as ImageIcon,
  Minus,
  Move,
  Quote,
  Rows3,
  Table as TableIcon,
  TableCellsMerge,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { LinkMenu } from './LinkMenu';
import { BTN, Divider, Group, RibbonButton, RibbonPopover, keepFocus } from './ribbon';

const GRID_ROWS = 6;
const GRID_COLS = 8;

/** Rejilla para elegir filas × columnas al insertar una tabla, como en Word. */
function TableSizePicker({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [hover, setHover] = useState({ rows: 3, cols: 3 });
  return (
    <div>
      <p className="text-xs text-[var(--color-text-soft)] mb-2 tabular-nums" aria-live="polite">
        Tabla de {hover.rows} × {hover.cols}
      </p>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 1fr)` }} onMouseLeave={() => setHover({ rows: 3, cols: 3 })}>
        {Array.from({ length: GRID_ROWS * GRID_COLS }, (_, i) => {
          const rows = Math.floor(i / GRID_COLS) + 1;
          const cols = (i % GRID_COLS) + 1;
          const on = rows <= hover.rows && cols <= hover.cols;
          return (
            <button
              key={i}
              type="button"
              onMouseDown={keepFocus}
              onMouseEnter={() => setHover({ rows, cols })}
              onFocus={() => setHover({ rows, cols })}
              onClick={() => onPick(rows, cols)}
              aria-label={`${rows} ${rows === 1 ? 'fila' : 'filas'} por ${cols} ${cols === 1 ? 'columna' : 'columnas'}`}
              className={cn(
                'aspect-square w-full rounded-sm border transition-colors',
                on ? 'bg-[color-mix(in_srgb,var(--color-primary)_20%,transparent)] border-[var(--color-primary)]' : 'border-[var(--color-gray-border)] hover:border-[var(--color-gray-mid)]'
              )}
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Pestaña «Insertar»: tablas, imágenes, enlaces y bloques. InkWorkspace le
 * antepone el grupo de formas y gráficas (objetos de la página).
 */
export function InsertToolbar({ editor, onInsertImage }: { editor: Editor; onInsertImage: () => void }) {
  const chain = () => editor.chain().focus();
  const inTable = useEditorState({ editor, selector: ({ editor: e }) => e.isActive('table') });

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <Group label="Tablas">
        <RibbonPopover
          label="Insertar tabla"
          width={248}
          trigger={
            <span className="inline-flex items-center gap-1.5 text-sm">
              <TableIcon size={16} /> Tabla
            </span>
          }
        >
          {(close) => (
            <TableSizePicker
              onPick={(rows, cols) => {
                if (inTable) return;
                chain().insertTable({ rows, cols, withHeaderRow: true }).run();
                close();
              }}
            />
          )}
        </RibbonPopover>
      </Group>

      <Divider />

      <Group label="Elementos">
        <RibbonButton label="Imagen" onClick={onInsertImage} className="gap-1.5 px-2 text-sm">
          <ImageIcon size={16} /> Imagen
        </RibbonButton>
        <LinkMenu editor={editor} />
        <RibbonButton label="Línea horizontal" onClick={() => chain().setHorizontalRule().run()}>
          <Minus size={16} />
        </RibbonButton>
        <RibbonButton label="Cita" onClick={() => chain().toggleBlockquote().run()}>
          <Quote size={15} />
        </RibbonButton>
        <RibbonButton label="Bloque de código" onClick={() => chain().toggleCodeBlock().run()}>
          <Code2 size={15} />
        </RibbonButton>
      </Group>
      {inTable && <span className="text-meta">Para insertar otra tabla, sal primero de la actual.</span>}
    </div>
  );
}

/**
 * Pestaña contextual «Tabla»: aparece solo con el cursor dentro de una tabla,
 * como en OneNote.
 */
export function TableToolbar({ editor }: { editor: Editor }) {
  const chain = () => editor.chain().focus();
  const can = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      merge: e.can().mergeCells(),
      split: e.can().splitCell(),
      deleteRow: e.can().deleteRow(),
      deleteColumn: e.can().deleteColumn(),
    }),
  });

  const text = 'gap-1.5 px-2 text-sm';
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <Group label="Filas">
        <RibbonButton label="Insertar fila arriba" onClick={() => chain().addRowBefore().run()} className={text}>
          <BetweenHorizontalStart size={16} /> Arriba
        </RibbonButton>
        <RibbonButton label="Insertar fila abajo" onClick={() => chain().addRowAfter().run()} className={text}>
          <BetweenHorizontalEnd size={16} /> Abajo
        </RibbonButton>
        <RibbonButton label="Eliminar fila" onClick={() => chain().deleteRow().run()} disabled={!can.deleteRow} className={text}>
          <Rows3 size={16} /> Quitar fila
        </RibbonButton>
      </Group>

      <Divider />

      <Group label="Columnas">
        <RibbonButton label="Insertar columna a la izquierda" onClick={() => chain().addColumnBefore().run()} className={text}>
          <BetweenVerticalStart size={16} /> Izquierda
        </RibbonButton>
        <RibbonButton label="Insertar columna a la derecha" onClick={() => chain().addColumnAfter().run()} className={text}>
          <BetweenVerticalEnd size={16} /> Derecha
        </RibbonButton>
        <RibbonButton label="Eliminar columna" onClick={() => chain().deleteColumn().run()} disabled={!can.deleteColumn} className={text}>
          <Columns3 size={16} /> Quitar columna
        </RibbonButton>
      </Group>

      <Divider />

      <Group label="Celdas">
        <RibbonButton label="Fila de encabezado" onClick={() => chain().toggleHeaderRow().run()} className={text}>
          Encabezado
        </RibbonButton>
        <RibbonButton
          label={can.split ? 'Dividir celda' : 'Combinar celdas'}
          onClick={() => chain().mergeOrSplit().run()}
          disabled={!can.merge && !can.split}
          className={text}
        >
          <TableCellsMerge size={16} /> {can.split ? 'Dividir' : 'Combinar'}
        </RibbonButton>
      </Group>

      <Divider />

      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={() => chain().deleteTable().run()}
        className={cn(BTN, text, 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15')}
      >
        <Trash2 size={15} /> Eliminar tabla
      </button>
    </div>
  );
}

/**
 * Pestaña contextual «Imagen» para una imagen dentro del texto (las de páginas
 * anteriores a las imágenes flotantes). Dentro del texto no se mueve ni se
 * redimensiona: «Hacer flotante» la convierte en objeto de la hoja, en el
 * mismo sitio y al mismo tamaño.
 */
export function InlineImageToolbar({ editor, onFloat }: { editor: Editor; onFloat: () => void }) {
  const text = 'gap-1.5 px-2 text-sm';
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <RibbonButton label="Hacer flotante para moverla y redimensionarla" onClick={onFloat} className={text}>
        <Move size={16} /> Hacer flotante
      </RibbonButton>
      <span className="text-meta px-1">Así podrás moverla y cambiar su tamaño libremente.</span>
      <Divider />
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={() => editor.chain().focus().deleteSelection().run()}
        className={cn(BTN, text, 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15')}
      >
        <Trash2 size={15} /> Eliminar imagen
      </button>
    </div>
  );
}
