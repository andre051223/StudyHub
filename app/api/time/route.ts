import { NextResponse } from 'next/server';

/**
 * Hora del servidor, para que el reloj del dashboard no dependa del reloj del
 * dispositivo (que puede ir adelantado o atrasado).
 *
 * Es pública a propósito: no expone datos de usuario. Debe ser dinámica y no
 * cacheable en ningún nivel, o devolvería una hora congelada.
 */
export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json(
    { now: Date.now() },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
