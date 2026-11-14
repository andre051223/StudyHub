'use client';

import { useEditorState, type Editor } from '@tiptap/react';
import {
  AArrowDown,
  AArrowUp,
  Baseline,
  Bold,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  List,
  ListChecks,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Rows3,
  Strikethrough,
  Subscript,
  Superscript,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
  Underline,
  Undo2,
} from 'lucide-react';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  LINE_SPACINGS,
  formatPt,
  matchFontFamily,
  parseLineSpacing,
} from '@/lib/editor/format';
import { cn } from '@/lib/utils';
import { ColorMenu } from './ColorMenu';
import { LinkMenu } from './LinkMenu';
import { currentFontSizePt } from './extensions';
import { Divider, Group, MenuItem, RibbonButton, RibbonPopover, SELECT } from './ribbon';

const ALIGNS = [
  { value: 'left', label: 'Alinear a la izquierda', shortcut: 'Ctrl+Mayús+L', icon: TextAlignStart },
  { value: 'center', label: 'Centrar', shortcut: 'Ctrl+Mayús+E', icon: TextAlignCenter },
  { value: 'right', label: 'Alinear a la derecha', shortcut: 'Ctrl+Mayús+R', icon: TextAlignEnd },
  { value: 'justify', label: 'Justificar', shortcut: 'Ctrl+Mayús+J', icon: TextAlignJustify },
] as const;

/**
 * Estado del formato donde está el cursor. En Tiptap 3 `useEditor` ya no
 * vuelve a renderizar en cada transacción, así que la barra se suscribe con
 * `useEditorState` (compara el resultado y solo repinta si cambia). Antes los
 * botones activos solo se actualizaban al escribir, no al mover el cursor.
 */
function useFormatState(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const style = e.getAttributes('textStyle');
      const block = e.isActive('heading') ? e.getAttributes('heading') : e.getAttributes('paragraph');
      return {
        bold: e.isActive('bold'),
        italic: e.isActive('italic'),
        underline: e.isActive('underline'),
        strike: e.isActive('strike'),
        subscript: e.isActive('subscript'),
        superscript: e.isActive('superscript'),
        h1: e.isActive('heading', { level: 1 }),
        h2: e.isActive('heading', { level: 2 }),
        h3: e.isActive('heading', { level: 3 }),
        bulletList: e.isActive('bulletList'),
        orderedList: e.isActive('orderedList'),
        taskList: e.isActive('taskList'),
        inList: e.isActive('listItem') || e.isActive('taskItem'),
        blockquote: e.isActive('blockquote'),
        codeBlock: e.isActive('codeBlock'),
        align: (block.textAlign as string | null) ?? 'left',
        lineSpacing: parseLineSpacing(block.lineSpacing) ?? 1,
        indent: Number(block.indent ?? 0),
        fontFamily: (style.fontFamily as string | null) ?? null,
        fontSize: currentFontSizePt(e),
        color: (style.color as string | null) ?? null,
        highlight: e.isActive('highlight') ? ((e.getAttributes('highlight').color as string | null) ?? '#fef08a') : null,
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
        canSinkList: e.can().sinkListItem('listItem') || e.can().sinkListItem('taskItem'),
        canLiftList: e.can().liftListItem('listItem') || e.can().liftListItem('taskItem'),
      };
    },
  });
}

/** Pestaña «Inicio»: formato de texto con teclado, al estilo de OneNote. */
export function HomeToolbar({ editor }: { editor: Editor }) {
  const s = useFormatState(editor);
  const chain = () => editor.chain().focus();
  const font = matchFontFamily(s.fontFamily);
  const sizeOptions = FONT_SIZES.includes(s.fontSize as (typeof FONT_SIZES)[number])
    ? [...FONT_SIZES]
    : [...FONT_SIZES, s.fontSize].sort((a, b) => a - b);

  function indent() {
    if (s.inList) chain().sinkListItem(editor.isActive('taskItem') ? 'taskItem' : 'listItem').run();
    else chain().indent().run();
  }

  function outdent() {
    if (s.inList) chain().liftListItem(editor.isActive('taskItem') ? 'taskItem' : 'listItem').run();
    else chain().outdent().run();
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <Group label="Deshacer y rehacer">
        <RibbonButton label="Deshacer" shortcut="Ctrl+Z" onClick={() => chain().undo().run()} disabled={!s.canUndo}>
          <Undo2 size={16} />
        </RibbonButton>
        <RibbonButton label="Rehacer" shortcut="Ctrl+Y" onClick={() => chain().redo().run()} disabled={!s.canRedo}>
          <Redo2 size={16} />
        </RibbonButton>
      </Group>

      <Divider />

      <Group label="Fuente">
        <label className="sr-only" htmlFor="font-family">
          Tipo de letra
        </label>
        <select
          id="font-family"
          value={font?.label ?? ''}
          onChange={(e) => {
            const option = FONT_FAMILIES.find((f) => f.label === e.target.value);
            if (!option) return;
            if (option.value) chain().setFontFamily(option.value).run();
            else chain().unsetFontFamily().run();
          }}
          className={cn(SELECT, 'w-40')}
          title="Tipo de letra"
        >
          {!font && <option value="">Otra</option>}
          {FONT_FAMILIES.map((f) => (
            <option key={f.label} value={f.label} style={{ fontFamily: f.value ?? undefined }}>
              {f.label}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="font-size">
          Tamaño de letra en puntos
        </label>
        <select
          id="font-size"
          value={String(s.fontSize)}
          onChange={(e) => chain().setFontSize(`${e.target.value}pt`).run()}
          className={cn(SELECT, 'w-[4.5rem] tabular-nums')}
          title="Tamaño de letra (pt)"
        >
          {sizeOptions.map((pt) => (
            <option key={pt} value={String(pt)}>
              {formatPt(pt)}
            </option>
          ))}
        </select>
        <RibbonButton label="Agrandar la letra" shortcut="Ctrl+Mayús+>" onClick={() => chain().increaseFontSize().run()} disabled={s.fontSize >= 72}>
          <AArrowUp size={17} />
        </RibbonButton>
        <RibbonButton label="Reducir la letra" shortcut="Ctrl+Mayús+<" onClick={() => chain().decreaseFontSize().run()} disabled={s.fontSize <= 8}>
          <AArrowDown size={17} />
        </RibbonButton>
      </Group>

      <Divider />

      <Group label="Estilo de carácter">
        <RibbonButton label="Negrita" shortcut="Ctrl+B" active={s.bold} onClick={() => chain().toggleBold().run()}>
          <Bold size={15} />
        </RibbonButton>
        <RibbonButton label="Cursiva" shortcut="Ctrl+I" active={s.italic} onClick={() => chain().toggleItalic().run()}>
          <Italic size={15} />
        </RibbonButton>
        <RibbonButton label="Subrayado" shortcut="Ctrl+U" active={s.underline} onClick={() => chain().toggleUnderline().run()}>
          <Underline size={15} />
        </RibbonButton>
        <RibbonButton label="Tachado" shortcut="Ctrl+Mayús+S" active={s.strike} onClick={() => chain().toggleStrike().run()}>
          <Strikethrough size={15} />
        </RibbonButton>
        <RibbonButton
          label="Subíndice"
          shortcut="Ctrl+,"
          active={s.subscript}
          onClick={() => chain().unsetSuperscript().toggleSubscript().run()}
        >
          <Subscript size={15} />
        </RibbonButton>
        <RibbonButton
          label="Superíndice"
          shortcut="Ctrl+."
          active={s.superscript}
          onClick={() => chain().unsetSubscript().toggleSuperscript().run()}
        >
          <Superscript size={15} />
        </RibbonButton>
        <ColorMenu
          label="Color de texto"
          icon={<Baseline size={16} />}
          value={s.color}
          // Sin focus(): mover el foco al editor cerraría el selector de color nativo.
          onChange={(c) => editor.chain().setColor(c).run()}
          onClear={() => chain().unsetColor().run()}
          clearLabel="Automático"
        />
        <ColorMenu
          label="Color de resaltado"
          icon={<Highlighter size={16} />}
          value={s.highlight}
          onChange={(c) => editor.chain().setHighlight({ color: c }).run()}
          onClear={() => chain().unsetHighlight().run()}
          clearLabel="Sin resaltado"
        />
        <RibbonButton
          label="Borrar formato"
          onClick={() =>
            chain()
              .unsetAllMarks()
              .clearNodes()
              .unsetTextAlign()
              .resetAttributes('paragraph', ['indent', 'lineSpacing'])
              .resetAttributes('heading', ['indent', 'lineSpacing'])
              .run()
          }
        >
          <RemoveFormatting size={16} />
        </RibbonButton>
      </Group>

      <Divider />

      <Group label="Encabezados">
        <RibbonButton label="Título 1" shortcut="Ctrl+Alt+1" active={s.h1} onClick={() => chain().toggleHeading({ level: 1 }).run()}>
          <Heading1 size={16} />
        </RibbonButton>
        <RibbonButton label="Título 2" shortcut="Ctrl+Alt+2" active={s.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
          <Heading2 size={16} />
        </RibbonButton>
        <RibbonButton label="Título 3" shortcut="Ctrl+Alt+3" active={s.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
          <Heading3 size={16} />
        </RibbonButton>
      </Group>

      <Divider />

      <Group label="Listas y sangría">
        <RibbonButton label="Lista con viñetas" shortcut="Ctrl+Mayús+8" active={s.bulletList} onClick={() => chain().toggleBulletList().run()}>
          <List size={16} />
        </RibbonButton>
        <RibbonButton label="Lista numerada" shortcut="Ctrl+Mayús+7" active={s.orderedList} onClick={() => chain().toggleOrderedList().run()}>
          <ListOrdered size={16} />
        </RibbonButton>
        <RibbonButton label="Lista de verificación" shortcut="Ctrl+Mayús+9" active={s.taskList} onClick={() => chain().toggleTaskList().run()}>
          <ListChecks size={16} />
        </RibbonButton>
        <RibbonButton
          label="Reducir sangría"
          shortcut="Mayús+Tab"
          onClick={outdent}
          disabled={s.inList ? !s.canLiftList : s.indent === 0}
        >
          <ListIndentDecrease size={16} />
        </RibbonButton>
        <RibbonButton label="Aumentar sangría" shortcut="Tab" onClick={indent} disabled={s.inList && !s.canSinkList}>
          <ListIndentIncrease size={16} />
        </RibbonButton>
      </Group>

      <Divider />

      <Group label="Párrafo">
        {ALIGNS.map(({ value, label, shortcut, icon: Icon }) => (
          <RibbonButton
            key={value}
            label={label}
            shortcut={shortcut}
            active={s.align === value}
            onClick={() => chain().setTextAlign(value).run()}
          >
            <Icon size={16} />
          </RibbonButton>
        ))}
        <RibbonPopover label="Interlineado" width={168} trigger={<Rows3 size={16} />} active={s.lineSpacing !== 1}>
          {(close) => (
            <div role="menu" aria-label="Interlineado">
              {LINE_SPACINGS.map((v) => (
                <MenuItem
                  key={v}
                  selected={s.lineSpacing === v}
                  onSelect={() => {
                    chain().setLineSpacing(v).run();
                    close();
                  }}
                >
                  {formatPt(v)} {v === 1 ? 'renglón' : 'renglones'}
                </MenuItem>
              ))}
            </div>
          )}
        </RibbonPopover>
      </Group>

      <Divider />

      <Group label="Bloques">
        <RibbonButton label="Cita" shortcut="Ctrl+Mayús+B" active={s.blockquote} onClick={() => chain().toggleBlockquote().run()}>
          <Quote size={15} />
        </RibbonButton>
        <RibbonButton label="Bloque de código" shortcut="Ctrl+Alt+C" active={s.codeBlock} onClick={() => chain().toggleCodeBlock().run()}>
          <Code2 size={15} />
        </RibbonButton>
        <LinkMenu editor={editor} />
      </Group>
    </div>
  );
}
