import { Extension, type CommandProps, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { TableKit } from '@tiptap/extension-table';
import { common, createLowlight } from 'lowlight';
import {
  INDENT_EM,
  clampIndent,
  parseFontSize,
  parseLineSpacing,
  pxToPt,
  stepFontSize,
} from '@/lib/editor/format';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    indent: {
      /** Aumenta un nivel la sangría de los párrafos y encabezados seleccionados. */
      indent: () => ReturnType;
      /** Reduce un nivel la sangría. */
      outdent: () => ReturnType;
    };
    lineSpacing: {
      /** Interlineado en múltiplos del renglón del papel (1 lo quita). */
      setLineSpacing: (spacing: number) => ReturnType;
    };
    fontSizeStep: {
      increaseFontSize: () => ReturnType;
      decreaseFontSize: () => ReturnType;
    };
  }
}

/** Bloques que admiten sangría e interlineado. */
const BLOCK_TYPES = ['paragraph', 'heading'];

const lowlight = createLowlight(common);

/**
 * Sangría de párrafos y encabezados (Tab / Mayús+Tab), guardada como nivel en
 * `data-indent`. En listas y tablas Tab ya tiene dueño (anidar elemento,
 * pasar de celda): esta extensión tiene menos prioridad y solo actúa fuera de
 * ellas. Tiptap no trae una sangría gratuita, por eso es propia.
 */
const Indent = Extension.create({
  name: 'indent',
  priority: 50,

  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => clampIndent(el.getAttribute('data-indent')),
            renderHTML: (attrs) =>
              attrs.indent
                ? { 'data-indent': attrs.indent, style: `margin-left: ${attrs.indent * INDENT_EM}em` }
                : {},
          },
        },
      },
    ];
  },

  addCommands() {
    const change =
      (delta: number) =>
      () =>
      ({ tr, state, dispatch }: CommandProps) => {
        let changed = false;
        state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
          if (!BLOCK_TYPES.includes(node.type.name)) return true;
          const next = clampIndent((node.attrs.indent ?? 0) + delta);
          if (next !== node.attrs.indent) {
            changed = true;
            if (dispatch) tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
          }
          return false;
        });
        return changed;
      };
    return { indent: change(1), outdent: change(-1) };
  },

  addKeyboardShortcuts() {
    // Dentro de un párrafo o encabezado Tab nunca saca el foco del editor,
    // aunque la sangría ya esté al máximo: así se comporta un procesador de
    // texto. En bloques de código y en el resto, Tab sigue su curso.
    const inBlock = () => BLOCK_TYPES.includes(this.editor.state.selection.$from.parent.type.name);
    const inList = () => this.editor.isActive('listItem') || this.editor.isActive('taskItem');
    return {
      Tab: () => {
        if (inList()) return true;
        if (!inBlock()) return false;
        this.editor.commands.indent();
        return true;
      },
      'Shift-Tab': () => {
        if (inList()) return true;
        if (!inBlock()) return false;
        this.editor.commands.outdent();
        return true;
      },
      // Retroceso al principio de un párrafo con sangría la reduce, como en Word.
      Backspace: () => {
        const { selection } = this.editor.state;
        const { $from, empty } = selection;
        if (!empty || $from.parentOffset !== 0) return false;
        if (!BLOCK_TYPES.includes($from.parent.type.name) || !$from.parent.attrs.indent) return false;
        return this.editor.commands.outdent();
      },
    };
  },
});

/**
 * Interlineado de párrafos y encabezados como múltiplo del renglón del papel
 * (`--line-spacing`). Las reglas de globals.css lo multiplican por
 * `--paper-line`, así con 2 el texto sigue cayendo sobre los renglones.
 */
const LineSpacing = Extension.create({
  name: 'lineSpacing',

  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          lineSpacing: {
            default: null,
            parseHTML: (el) => parseLineSpacing(el.getAttribute('data-line-spacing')),
            renderHTML: (attrs) =>
              attrs.lineSpacing
                ? { 'data-line-spacing': attrs.lineSpacing, style: `--line-spacing: ${attrs.lineSpacing}` }
                : {},
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setLineSpacing:
        (spacing: number) =>
        ({ commands }) => {
          const value = parseLineSpacing(spacing);
          return BLOCK_TYPES.map((type) => commands.updateAttributes(type, { lineSpacing: value })).some(Boolean);
        },
    };
  },
});

/** Tamaño en puntos del texto donde está el cursor, leído del estilo o del DOM. */
export function currentFontSizePt(editor: Editor): number {
  const stored = parseFontSize(editor.getAttributes('textStyle').fontSize);
  if (stored) return stored;
  try {
    const { node } = editor.view.domAtPos(editor.state.selection.from);
    const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
    const px = el ? parseFloat(window.getComputedStyle(el).fontSize) : NaN;
    if (Number.isFinite(px)) return pxToPt(px);
  } catch {
    // Sin vista montada: tamaño de cuerpo por defecto.
  }
  return 12;
}

/** Agrandar y reducir la letra: botones A+/A− y Ctrl+Mayús+> / Ctrl+Mayús+<. */
const FontSizeStep = Extension.create({
  name: 'fontSizeStep',

  addCommands() {
    const step =
      (dir: 1 | -1) =>
      () =>
      ({ commands }: CommandProps) =>
        commands.setFontSize(`${stepFontSize(currentFontSizePt(this.editor), dir)}pt`);
    return { increaseFontSize: step(1), decreaseFontSize: step(-1) };
  },

  addKeyboardShortcuts() {
    const up = () => this.editor.commands.increaseFontSize();
    const down = () => this.editor.commands.decreaseFontSize();
    return {
      // Teclado estadounidense: Mayús+. es «>» y Mayús+, es «<». En el
      // español, «>» es Mayús+< y «<» va sin Mayús.
      'Mod-Shift->': up,
      'Mod-Shift-<': down,
      'Mod-<': down,
      'Mod-]': up,
      'Mod-[': down,
    };
  },
});

/**
 * Extensiones del editor de páginas.
 *
 * StarterKit 3 ya incluye encabezados, enlaces, subrayado, tachado, citas,
 * listas, deshacer/rehacer y línea horizontal: se configuran aquí en vez de
 * registrarlos aparte (antes Heading y Link se añadían dos veces y Tiptap
 * avisaba de la extensión duplicada).
 */
export function buildEditorExtensions() {
  return [
    StarterKit.configure({
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
    }),
    CodeBlockLowlight.configure({ lowlight }),
    Image.configure({ inline: false, allowBase64: true }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder: 'Empieza a escribir tus apuntes...' }),
    TextStyle,
    FontFamily,
    FontSize,
    Color,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: BLOCK_TYPES }),
    Subscript,
    Superscript,
    TableKit.configure({ table: { resizable: false } }),
    Indent,
    LineSpacing,
    FontSizeStep,
  ];
}
