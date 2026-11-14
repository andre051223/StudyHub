/**
 * Analizador de expresiones y = f(x) para las gráficas de función.
 *
 * Seguro por construcción: no usa `eval` ni `new Function`. Convierte el
 * texto en un árbol de funciones cerradas que solo saben hacer aritmética y
 * llamar a una lista fija de funciones de `Math`. Cualquier otra cosa es un
 * error de sintaxis.
 *
 * Admite: números (con punto o coma decimal: 0.5 y 0,5), x, pi / π, e,
 * + − × ÷ ^ (y ², ³), paréntesis, valor absoluto |x|, multiplicación
 * implícita (2x, 3sin(x), (x+1)(x−1)) y un prefijo «y =» o «f(x) =».
 */

export type CompiledFn = (x: number) => number;

export type CompileResult = { ok: true; fn: CompiledFn } | { ok: false; error: string };

export const MAX_EXPRESSION_LENGTH = 200;
const MAX_DEPTH = 40;

const FUNCTIONS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sen: Math.sin, // nombre en español
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  arcsin: Math.asin,
  arccos: Math.acos,
  arctan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  raiz: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  log2: Math.log2,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
};

const CONSTANTS: Record<string, number> = { pi: Math.PI, 'π': Math.PI, e: Math.E };

/** Nombres conocidos, del más largo al más corto, para partir «xsin» en x·sin. */
const NAMES = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), 'x'].sort((a, b) => b.length - a.length);

type Token =
  | { kind: 'num'; value: number; pos: number }
  | { kind: 'name'; value: string; pos: number }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' | '^' | '(' | ')' | '|'; pos: number };

class SyntaxError_ extends Error {}

function fail(message: string): never {
  throw new SyntaxError_(message);
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch) || (ch === ',' && /[0-9]/.test(src[i + 1] ?? '') && /[0-9]/.test(src[i - 1] ?? ''))) {
      let j = i;
      let text = '';
      while (j < src.length) {
        const c = src[j];
        if (/[0-9]/.test(c)) text += c;
        else if (c === '.' || (c === ',' && /[0-9]/.test(src[j + 1] ?? ''))) text += '.';
        else break;
        j++;
      }
      if ((text.match(/\./g) ?? []).length > 1 || text === '.') fail(`Número mal escrito cerca de «${src.slice(i, j)}».`);
      tokens.push({ kind: 'num', value: Number(text), pos: i });
      i = j;
      continue;
    }
    if (ch === '²' || ch === '³') {
      tokens.push({ kind: 'op', value: '^', pos: i }, { kind: 'num', value: ch === '²' ? 2 : 3, pos: i });
      i++;
      continue;
    }
    const op = ({ '+': '+', '-': '-', '−': '-', '*': '*', '×': '*', '·': '*', '/': '/', '÷': '/', '^': '^', '(': '(', ')': ')', '|': '|' } as const)[
      ch as '+'
    ];
    if (op) {
      tokens.push({ kind: 'op', value: op, pos: i });
      i++;
      continue;
    }
    if (/[a-zA-Zπ]/.test(ch)) {
      const rest = src.slice(i).toLowerCase();
      const name = NAMES.find((n) => rest.startsWith(n));
      if (!name) {
        const word = /^[a-zπ0-9]+/i.exec(src.slice(i))?.[0] ?? ch;
        fail(`No conozco «${word}». Usa x, números y funciones como sin, cos, sqrt o ln.`);
      }
      tokens.push({ kind: 'name', value: name, pos: i });
      i += name.length;
      continue;
    }
    fail(`Carácter no permitido: «${ch}».`);
  }
  return tokens;
}

type Node = (x: number) => number;

class Parser {
  private i = 0;
  private depth = 0;
  constructor(private tokens: Token[]) {}

  parse(): Node {
    if (this.tokens.length === 0) fail('Escribe una expresión, por ejemplo x^2 − 3.');
    const node = this.add();
    const extra = this.peek();
    if (extra) fail(extra.kind === 'op' && extra.value === ')' ? 'Sobra un paréntesis de cierre.' : 'La expresión no está completa o tiene algo de más.');
    return node;
  }

  private peek(): Token | undefined {
    return this.tokens[this.i];
  }

  private isOp(value: string): boolean {
    const t = this.peek();
    return t?.kind === 'op' && t.value === value;
  }

  private enter() {
    if (++this.depth > MAX_DEPTH) fail('La expresión está demasiado anidada.');
  }

  private add(): Node {
    let left = this.mul();
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.tokens[this.i++] as { value: string }).value;
      const a = left;
      const b = this.mul();
      left = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return left;
  }

  /** ¿Empieza aquí un factor? Sirve para la multiplicación implícita (2x). */
  private startsFactor(): boolean {
    const t = this.peek();
    if (!t) return false;
    return t.kind === 'num' || t.kind === 'name' || (t.kind === 'op' && t.value === '(');
  }

  private mul(): Node {
    let left = this.unary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/')) {
        const op = (this.tokens[this.i++] as { value: string }).value;
        const a = left;
        const b = this.unary();
        left = op === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (this.startsFactor()) {
        const a = left;
        const b = this.pow();
        left = (x) => a(x) * b(x);
      } else {
        return left;
      }
    }
  }

  private unary(): Node {
    if (this.isOp('-')) {
      this.i++;
      this.enter();
      const a = this.unary();
      this.depth--;
      return (x) => -a(x);
    }
    if (this.isOp('+')) {
      this.i++;
      return this.unary();
    }
    return this.pow();
  }

  /** Potencia, asociativa por la derecha: 2^3^2 = 2^9. Y −x^2 = −(x^2). */
  private pow(): Node {
    const base = this.primary();
    if (this.isOp('^')) {
      this.i++;
      this.enter();
      const exp = this.unary();
      this.depth--;
      return (x) => Math.pow(base(x), exp(x));
    }
    return base;
  }

  private primary(): Node {
    const t = this.peek();
    if (!t) fail('Falta un número o una x al final.');
    this.i++;
    if (t.kind === 'num') {
      const v = t.value;
      return () => v;
    }
    if (t.kind === 'name') {
      if (t.value === 'x') return (x) => x;
      if (t.value in CONSTANTS) {
        const v = CONSTANTS[t.value];
        return () => v;
      }
      const fn = FUNCTIONS[t.value];
      // Se exigen paréntesis: «sin 2x» es ambiguo (¿sin(2)·x o sin(2x)?).
      if (!this.isOp('(')) fail(`Después de «${t.value}» van paréntesis, por ejemplo ${t.value}(x).`);
      this.i++;
      this.enter();
      const arg = this.add();
      this.depth--;
      if (!this.isOp(')')) fail('Falta cerrar un paréntesis.');
      this.i++;
      return (x) => fn(arg(x));
    }
    if (t.value === '(') {
      this.enter();
      const inner = this.add();
      this.depth--;
      if (!this.isOp(')')) fail('Falta cerrar un paréntesis.');
      this.i++;
      return inner;
    }
    if (t.value === '|') {
      this.enter();
      const inner = this.add();
      this.depth--;
      if (!this.isOp('|')) fail('Falta cerrar el valor absoluto con «|».');
      this.i++;
      return (x) => Math.abs(inner(x));
    }
    fail(t.value === ')' ? 'Hay un paréntesis de cierre sin abrir.' : `Falta un número antes de «${t.value}».`);
  }
}

/** Quita «y =» o «f(x) =» del principio. */
function stripPrefix(src: string): string {
  return src.replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=/i, '');
}

export function compileExpression(source: string): CompileResult {
  const src = stripPrefix(source ?? '');
  if (src.length > MAX_EXPRESSION_LENGTH) return { ok: false, error: `Máximo ${MAX_EXPRESSION_LENGTH} caracteres.` };
  try {
    const node = new Parser(tokenize(src)).parse();
    return { ok: true, fn: node };
  } catch (e) {
    if (e instanceof SyntaxError_) return { ok: false, error: e.message };
    throw e;
  }
}

/**
 * Muestrea f entre xMin y xMax y devuelve tramos continuos de puntos [x, y].
 * Corta el trazo donde f no está definida (raíz de negativo, log de 0) o
 * salta de golpe fuera del rango visible (asíntotas de tan(x) o 1/x), para
 * no unir con una recta vertical los dos lados de la asíntota.
 */
export function sampleFunction(
  fn: CompiledFn,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  samples = 400
): [number, number][][] {
  const segments: [number, number][][] = [];
  let current: [number, number][] = [];
  const span = yMax - yMin;
  let prevY: number | null = null;
  for (let i = 0; i <= samples; i++) {
    const x = xMin + ((xMax - xMin) * i) / samples;
    const y = fn(x);
    const usable = Number.isFinite(y);
    const jump = usable && prevY !== null && Math.abs(y - prevY) > span * 2 && (y > yMax || y < yMin || prevY > yMax || prevY < yMin);
    if (!usable || jump) {
      if (current.length > 1) segments.push(current);
      current = [];
    }
    if (usable) current.push([x, y]);
    prevY = usable ? y : null;
  }
  if (current.length > 1) segments.push(current);
  return segments;
}
