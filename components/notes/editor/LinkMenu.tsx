'use client';

import { useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import { Link as LinkIcon, Unlink } from 'lucide-react';
import { RibbonPopover } from './ribbon';

/** Acepta «ejemplo.com» y le añade https://; rechaza esquemas peligrosos. */
function normalizeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Insertar o editar un enlace. Ctrl+K está reservado para la paleta de
 * comandos de la aplicación, así que el enlace no tiene atajo propio.
 */
export function LinkMenu({ editor }: { editor: Editor }) {
  const { active, href } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      active: e.isActive('link'),
      href: (e.getAttributes('link').href as string | undefined) ?? '',
    }),
  });

  return (
    <RibbonPopover label={active ? 'Editar enlace' : 'Insertar enlace'} trigger={<LinkIcon size={15} />} active={active} width={300} bare>
      {(close) => <LinkForm key={href} editor={editor} initial={href} active={active} close={close} />}
    </RibbonPopover>
  );
}

function LinkForm({ editor, initial, active, close }: { editor: Editor; initial: string; active: boolean; close: () => void }) {
  const [url, setUrl] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const href = normalizeUrl(url);
    if (!href) return setError('Escribe una dirección web válida.');
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !active) {
      // Sin texto seleccionado se inserta la propia dirección como enlace.
      chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      chain.extendMarkRange('link').setLink({ href }).run();
    }
    close();
  }

  return (
    <form onSubmit={apply} className="space-y-2">
      <label className="block text-xs text-[var(--color-text-soft)]" htmlFor="link-url">
        Dirección del enlace
      </label>
      <input
        id="link-url"
        type="text"
        inputMode="url"
        autoFocus
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setError(null);
        }}
        placeholder="https://"
        aria-invalid={error ? true : undefined}
        className="w-full h-9 pointer-coarse:h-11 px-2.5 text-sm rounded-md border border-[var(--color-gray-border)] bg-[var(--color-surface)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
      />
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        {active ? (
          <button
            type="button"
            onClick={() => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run();
              close();
            }}
            className="inline-flex items-center gap-1.5 h-9 pointer-coarse:h-11 px-2.5 rounded-md text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15"
          >
            <Unlink size={14} /> Quitar enlace
          </button>
        ) : (
          <span />
        )}
        <button
          type="submit"
          className="h-9 pointer-coarse:h-11 px-3 rounded-md text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display hover:bg-[var(--color-primary-dark)]"
        >
          {active ? 'Guardar' : 'Insertar'}
        </button>
      </div>
    </form>
  );
}
