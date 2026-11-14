import { describe, expect, it } from 'vitest';
import {
  FONT_FAMILIES,
  MAX_INDENT,
  clampIndent,
  formatPt,
  matchFontFamily,
  parseFontSize,
  parseLineSpacing,
  pxToPt,
  stepFontSize,
} from './format';

describe('parseFontSize', () => {
  it('lee puntos, píxeles y números sueltos', () => {
    expect(parseFontSize('12pt')).toBe(12);
    expect(parseFontSize('16px')).toBe(12);
    expect(parseFontSize('18px')).toBe(13.5);
    expect(parseFontSize('14')).toBe(14);
    expect(parseFontSize(' 10.5pt ')).toBe(10.5);
  });

  it('rechaza lo que no entiende', () => {
    expect(parseFontSize(null)).toBeNull();
    expect(parseFontSize('')).toBeNull();
    expect(parseFontSize('grande')).toBeNull();
    expect(parseFontSize('1em')).toBeNull();
    expect(parseFontSize('0pt')).toBeNull();
  });
});

describe('pxToPt', () => {
  it('redondea a medio punto', () => {
    expect(pxToPt(16)).toBe(12);
    expect(pxToPt(17)).toBe(13);
  });
});

describe('stepFontSize', () => {
  it('salta al siguiente tamaño de la lista', () => {
    expect(stepFontSize(12, 1)).toBe(14);
    expect(stepFontSize(12, -1)).toBe(11);
  });

  it('desde un tamaño intermedio va al más cercano en esa dirección', () => {
    expect(stepFontSize(13.5, 1)).toBe(14);
    expect(stepFontSize(13.5, -1)).toBe(12);
  });

  it('no sale del rango de 8 a 72 pt', () => {
    expect(stepFontSize(72, 1)).toBe(72);
    expect(stepFontSize(8, -1)).toBe(8);
    expect(stepFontSize(100, 1)).toBe(72);
    expect(stepFontSize(4, -1)).toBe(8);
  });
});

describe('formatPt', () => {
  it('usa coma decimal', () => {
    expect(formatPt(13.5)).toBe('13,5');
    expect(formatPt(12)).toBe('12');
  });
});

describe('matchFontFamily', () => {
  it('sin estilo es Roboto, la letra por defecto', () => {
    expect(matchFontFamily(null)?.label).toBe('Roboto');
  });

  it('reconoce el valor aunque el navegador cambie comillas y espacios', () => {
    expect(matchFontFamily("'Times New Roman',Times,serif")?.label).toBe('Times New Roman');
    expect(matchFontFamily('var(--font-caveat), cursive')?.label).toBe('Caveat (manuscrita)');
  });

  it('cae en la primera familia si el resto difiere', () => {
    expect(matchFontFamily('Georgia, "Palatino", serif')?.label).toBe('Georgia');
  });

  it('devuelve null para una letra desconocida', () => {
    expect(matchFontFamily('Comic Sans MS')).toBeNull();
  });

  it('cada opción se reconoce a sí misma', () => {
    for (const f of FONT_FAMILIES) expect(matchFontFamily(f.value)).toBe(f);
  });
});

describe('parseLineSpacing', () => {
  it('acepta los múltiplos de la lista salvo el sencillo', () => {
    expect(parseLineSpacing(1.5)).toBe(1.5);
    expect(parseLineSpacing('2')).toBe(2);
    expect(parseLineSpacing(1)).toBeNull();
    expect(parseLineSpacing(1.2)).toBeNull();
    expect(parseLineSpacing('x')).toBeNull();
  });
});

describe('clampIndent', () => {
  it('limita la sangría a niveles enteros de 0 al máximo', () => {
    expect(clampIndent(3)).toBe(3);
    expect(clampIndent(-1)).toBe(0);
    expect(clampIndent(MAX_INDENT + 4)).toBe(MAX_INDENT);
    expect(clampIndent('2')).toBe(2);
    expect(clampIndent(undefined)).toBe(0);
    expect(clampIndent(1.6)).toBe(2);
  });
});
