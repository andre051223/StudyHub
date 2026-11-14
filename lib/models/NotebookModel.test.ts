import { describe, it, expect } from 'vitest';
import type { Notebook } from '../types';
import { withStats } from './NotebookModel';

function notebook(id: string, updated_at = '2026-11-01T10:00:00.000Z'): Notebook {
  return {
    id,
    user_id: 'u1',
    name: id,
    color: '#67b31f',
    default_paper: 'ruled',
    position: 0,
    is_default: false,
    created_at: '2026-11-01T10:00:00.000Z',
    updated_at,
  };
}

describe('withStats', () => {
  it('cuenta secciones y páginas por cuaderno y toma la última edición de sus páginas', () => {
    const [a, b] = withStats(
      [notebook('a'), notebook('b')],
      [
        { id: 's1', notebook_id: 'a' },
        { id: 's2', notebook_id: 'a' },
        { id: 's3', notebook_id: 'b' },
      ],
      [
        { section_id: 's1', updated_at: '2026-11-10T12:00:00.000Z' },
        { section_id: 's2', updated_at: '2026-11-12T08:00:00.000Z' },
      ]
    );
    expect(a).toMatchObject({ section_count: 2, page_count: 2, last_edited_at: '2026-11-12T08:00:00.000Z' });
    // Sin páginas, la última edición es la del propio cuaderno.
    expect(b).toMatchObject({ section_count: 1, page_count: 0, last_edited_at: '2026-11-01T10:00:00.000Z' });
  });

  it('ignora páginas de secciones desconocidas', () => {
    const [a] = withStats([notebook('a')], [], [{ section_id: 'x', updated_at: '2026-11-12T08:00:00.000Z' }]);
    expect(a.page_count).toBe(0);
  });
});
