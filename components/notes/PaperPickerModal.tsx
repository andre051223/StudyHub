'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { PaperType } from '@/lib/types';
import { Modal } from '@/components/shared/Modal';
import { PaperSwatch } from './PaperSwatch';
import { PAPER_TYPES } from './paper';

interface Props {
  /** Papel preseleccionado: el por defecto del cuaderno. */
  defaultPaper: PaperType;
  creating: boolean;
  onClose: () => void;
  onConfirm: (paper: PaperType) => void;
}

/** «Nueva página»: elegir el tipo de papel con su vista previa. */
export function PaperPickerModal({ defaultPaper, creating, onClose, onConfirm }: Props) {
  const [paper, setPaper] = useState<PaperType>(defaultPaper);

  return (
    <Modal open onClose={onClose} title="Nueva página" description="Elige el tipo de papel. Podrás cambiarlo después." size="md">
      <div className="px-6 py-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 justify-items-center">
          {PAPER_TYPES.map((type) => (
            <PaperSwatch key={type} type={type} selected={paper === type} onSelect={() => setPaper(type)} />
          ))}
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onClose}
            disabled={creating}
            className="px-4 py-2 text-sm text-[var(--color-text-soft)] border border-[var(--color-gray-border)] rounded-lg hover:bg-[var(--color-gray-light)] transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onConfirm(paper)}
            disabled={creating}
            autoFocus
            className="px-4 py-2 text-sm font-semibold bg-[var(--color-primary)] text-[var(--color-on-primary)] font-display rounded-lg hover:bg-[var(--color-primary-dark)] disabled:opacity-60 transition-colors flex items-center gap-2"
          >
            {creating && <Loader2 size={14} className="animate-spin" />}
            Crear página
          </button>
        </div>
      </div>
    </Modal>
  );
}
