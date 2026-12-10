import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { StudySession } from '../types';
import {
  SessionModel,
  MAX_DEEP_WORK_MINUTES,
  MIN_POMODORO_FOCUS_MINUTES,
  MAX_POMODORO_FOCUS_MINUTES,
  type CreateSessionInput,
} from './SessionModel';

/**
 * Cliente de Supabase falso: cada método de la consulta devuelve la propia
 * cadena y `single` / `maybeSingle` resuelven con la fila indicada. Registra
 * lo que se intentó insertar o actualizar.
 */
function fakeSupabase(existing: Partial<StudySession> | null = null) {
  const calls = { inserted: null as unknown, updated: null as unknown };
  const chain = (): Record<string, unknown> => {
    let payload: unknown = null;
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q;
    q.insert = (row: unknown) => {
      calls.inserted = row;
      payload = row;
      return q;
    };
    q.update = (row: unknown) => {
      calls.updated = row;
      payload = { ...existing, ...(row as object) };
      return q;
    };
    q.single = async () => ({ data: payload ?? existing, error: null });
    q.maybeSingle = async () => ({ data: existing, error: null });
    return q;
  };
  const client = { from: () => chain() } as unknown as SupabaseClient;
  return { client, calls };
}

const USER = 'user-1';

function input(overrides: Partial<CreateSessionInput>): CreateSessionInput {
  return {
    duration_minutes: 25,
    actual_duration_seconds: 25 * 60,
    mode: 'simple',
    started_at: '2026-11-28T14:00:00.000Z',
    completed_at: '2026-11-28T14:25:00.000Z',
    ...overrides,
  };
}

describe('SessionModel.create: Trabajo profundo', () => {
  it('el máximo nuevo es 45 minutos', () => {
    expect(MAX_DEEP_WORK_MINUTES).toBe(45);
  });

  it('crear una sesión simple de 45 min pasa', async () => {
    const { client, calls } = fakeSupabase();
    await expect(
      new SessionModel(client).create(input({ duration_minutes: 45 }), USER)
    ).resolves.toBeTruthy();
    expect(calls.inserted).toMatchObject({ mode: 'simple', duration_minutes: 45 });
  });

  it('crear una sesión simple de 50 min falla', async () => {
    const { client, calls } = fakeSupabase();
    await expect(
      new SessionModel(client).create(input({ duration_minutes: 50 }), USER)
    ).rejects.toThrow('entre 10 y 45 minutos');
    expect(calls.inserted).toBeNull();
  });

  it('crear una sesión simple de menos de 10 min falla', async () => {
    const { client } = fakeSupabase();
    await expect(
      new SessionModel(client).create(input({ duration_minutes: 5 }), USER)
    ).rejects.toThrow();
  });

});

describe('SessionModel.create: Pomodoro', () => {
  it('crear un bloque de foco de 25 min pasa y guarda los ciclos', async () => {
    const { client, calls } = fakeSupabase();
    await expect(
      new SessionModel(client).create(
        input({ mode: 'pomodoro', duration_minutes: 25, pomodoro_cycles_completed: 2 }),
        USER
      )
    ).resolves.toBeTruthy();
    expect(calls.inserted).toMatchObject({
      mode: 'pomodoro',
      duration_minutes: 25,
      pomodoro_cycles_completed: 2,
    });
  });

  it('el bloque de foco admite de 5 a 90 min', async () => {
    const { client } = fakeSupabase();
    const model = new SessionModel(client);
    await expect(
      model.create(input({ mode: 'pomodoro', duration_minutes: MIN_POMODORO_FOCUS_MINUTES }), USER)
    ).resolves.toBeTruthy();
    await expect(
      model.create(input({ mode: 'pomodoro', duration_minutes: MAX_POMODORO_FOCUS_MINUTES }), USER)
    ).resolves.toBeTruthy();
    await expect(model.create(input({ mode: 'pomodoro', duration_minutes: 4 }), USER)).rejects.toThrow(
      'entre 5 y 90'
    );
    await expect(model.create(input({ mode: 'pomodoro', duration_minutes: 91 }), USER)).rejects.toThrow();
    await expect(model.create(input({ mode: 'pomodoro', duration_minutes: null }), USER)).rejects.toThrow();
  });
});

describe('SessionModel.create: otros modos', () => {
  it('el cronómetro y el registro manual no cambian: sin duración planeada', async () => {
    const { client } = fakeSupabase();
    const model = new SessionModel(client);
    await expect(
      model.create(input({ mode: 'stopwatch', duration_minutes: null, actual_duration_seconds: 7200 }), USER)
    ).resolves.toBeTruthy();
    await expect(model.create(input({ mode: 'manual', duration_minutes: null }), USER)).resolves.toBeTruthy();
    await expect(model.create(input({ mode: 'stopwatch', duration_minutes: 30 }), USER)).rejects.toThrow();
  });
});

describe('SessionModel.update: sesiones existentes', () => {
  const oldSimple: Partial<StudySession> = {
    id: 's1',
    user_id: USER,
    mode: 'simple',
    duration_minutes: 60,
    actual_duration_seconds: 3600,
  };

  it('editar una sesión simple existente de 60 min pasa', async () => {
    const { client, calls } = fakeSupabase(oldSimple);
    await expect(
      new SessionModel(client).update('s1', { duration_minutes: 60, notes: 'Repaso' }, USER)
    ).resolves.toMatchObject({ duration_minutes: 60, notes: 'Repaso' });
    expect(calls.updated).toMatchObject({ duration_minutes: 60 });
  });

  it('editar conserva el rango anterior (10–120), no el nuevo máximo', async () => {
    const { client } = fakeSupabase(oldSimple);
    const model = new SessionModel(client);
    await expect(model.update('s1', { duration_minutes: 120 }, USER)).resolves.toBeTruthy();
    await expect(model.update('s1', { duration_minutes: 121 }, USER)).rejects.toThrow('entre 10 y 120');
  });

  it('editar o corregir una sesión de Pomodoro funciona', async () => {
    const { client } = fakeSupabase({ id: 'p1', user_id: USER, mode: 'pomodoro', duration_minutes: 25 });
    const model = new SessionModel(client);
    await expect(model.update('p1', { notes: 'Cálculo' }, USER)).resolves.toBeTruthy();
    await expect(model.update('p1', { duration_minutes: 30 }, USER)).resolves.toBeTruthy();
  });

  it('eliminar una sesión de Pomodoro funciona', async () => {
    // `delete` encadena `.delete().eq().eq()` y espera el resultado.
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq']) q[m] = () => q;
    q.maybeSingle = async () => ({ data: { id: 'p1', user_id: USER, mode: 'pomodoro' }, error: null });
    q.delete = () => {
      const del: Record<string, unknown> = {};
      del.eq = () => del;
      del.then = (resolve: (v: unknown) => void) => resolve({ error: null });
      return del;
    };
    const deletable = { from: () => q } as unknown as SupabaseClient;
    await expect(new SessionModel(deletable).delete('p1', USER)).resolves.toBeUndefined();
  });
});
