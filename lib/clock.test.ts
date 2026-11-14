import { describe, it, expect } from 'vitest';
import {
  computeClockOffset,
  msUntilNextSecond,
  floorToSecond,
  formatColombiaTime,
  colombiaIsoString,
} from './clock';

// 13/11/2026 19:30:05.250 en Colombia = 14/11/2026 00:30:05.250 UTC.
const EVENING_UTC = Date.UTC(2026, 10, 14, 0, 30, 5, 250);

describe('computeClockOffset', () => {
  it('es cero si el dispositivo va en hora y la respuesta es instantánea', () => {
    expect(computeClockOffset(1_000_000, 1_000_000, 1_000_000)).toBe(0);
  });

  it('corrige un dispositivo adelantado 3 minutos', () => {
    const ahead = 3 * 60 * 1000;
    const server = 5_000_000;
    // El dispositivo marca 3 min más; la petición tarda 200 ms y el servidor
    // respondió a mitad del viaje.
    const sentAt = server + ahead - 100;
    const receivedAt = server + ahead + 100;
    expect(computeClockOffset(server, sentAt, receivedAt)).toBe(-ahead);
  });

  it('suma la mitad del tiempo de ida y vuelta', () => {
    expect(computeClockOffset(10_000, 9_000, 9_400)).toBe(10_000 + 200 - 9_400);
  });

  it('no se descontrola si el reloj local retrocede durante la petición', () => {
    expect(computeClockOffset(10_000, 9_500, 9_000)).toBe(1_000);
  });
});

describe('msUntilNextSecond', () => {
  it('espera el resto del segundo en curso', () => {
    expect(msUntilNextSecond(12_250)).toBe(750);
  });

  it('espera un segundo completo justo en el cambio', () => {
    expect(msUntilNextSecond(12_000)).toBe(1000);
  });
});

describe('floorToSecond', () => {
  it('trunca los milisegundos', () => {
    expect(floorToSecond(12_999)).toBe(12_000);
  });
});

describe('formatColombiaTime', () => {
  it('muestra la hora de Bogotá en 24 h aunque el instante sea otro día en UTC', () => {
    expect(formatColombiaTime(EVENING_UTC)).toBe('19:30:05');
  });

  it('usa 00 para la medianoche, no 24', () => {
    expect(formatColombiaTime(Date.UTC(2026, 10, 14, 5, 0, 0))).toBe('00:00:00');
  });
});

describe('colombiaIsoString', () => {
  it('lleva el desfase −05:00 y la fecha local de Colombia', () => {
    expect(colombiaIsoString(EVENING_UTC)).toBe('2026-11-13T19:30:05-05:00');
  });
});
