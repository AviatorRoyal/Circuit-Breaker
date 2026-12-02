/**
 * BenchScript — a small, sandboxed educational language for the programming
 * workstation. It is parsed and interpreted here; it has no access to the
 * browser, network or real hardware — only to the game's virtual GPIO.
 *
 *   let x = 0          const P = 500        x += 1
 *   if x > 3 { ... } else { ... }
 *   while cond { ... }  for i in 0..8 { ... }  loop { ... }
 *   fn name(a, b) { return a + b }
 */

export type Tok = { t: 'num' | 'id' | 'str' | 'op' | 'kw' | 'eof'; v: string; line: number; num?: number };

const KW = new Set(['let', 'const', 'if', 'else', 'while', 'for', 'in', 'loop', 'fn', 'return', 'break', 'continue', 'true', 'false']);
const OPS = ['..', '<<=', '>>=', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '+', '-', '*', '/', '%', '&', '|', '^', '~', '!', '<', '>', '=', '(', ')', '{', '}', ',', ';'];

export class SyntaxErr extends Error {
  constructor(msg: string, public line: number) {
    super(msg);
  }
}

export function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0, line = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '#' || (c === '/' && src[i + 1] === '/')) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c)) {
      const m = src.slice(i).match(/^(0x[0-9a-fA-F_]+|0b[01_]+|\d[\d_]*(\.\d+)?(e[-+]?\d+)?)/)!;
      const s = m[0].replace(/_/g, '');
      const num = s.startsWith('0x') ? parseInt(s.slice(2), 16) : s.startsWith('0b') ? parseInt(s.slice(2), 2) : parseFloat(s);
      out.push({ t: 'num', v: m[0], num, line });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = src.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/)!;
      out.push({ t: KW.has(m[0]) ? 'kw' : 'id', v: m[0], line });
      i += m[0].length;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"' && src[j] !== '\n') j++;
      if (src[j] !== '"') throw new SyntaxErr('unterminated string', line);
      out.push({ t: 'str', v: src.slice(i + 1, j), line });
      i = j + 1;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new SyntaxErr(`unexpected character '${c}'`, line);
    out.push({ t: 'op', v: op, line });
    i += op.length;
  }
  out.push({ t: 'eof', v: '', line });
  return out;
}

export type Expr =
  | { k: 'num'; v: number; line: number }
  | { k: 'str'; v: string; line: number }
  | { k: 'var'; name: string; line: number }
  | { k: 'un'; op: string; e: Expr; line: number }
  | { k: 'bin'; op: string; a: Expr; b: Expr; line: number }
  | { k: 'call'; name: string; args: Expr[]; line: number };

export type Stmt =
  | { k: 'let'; name: string; e: Expr; cnst: boolean; line: number }
  | { k: 'assign'; name: string; op: string; e: Expr; line: number }
  | { k: 'if'; c: Expr; a: Stmt[]; b: Stmt[] | null; line: number }
  | { k: 'while'; c: Expr; body: Stmt[]; line: number }
  | { k: 'for'; name: string; from: Expr; to: Expr; body: Stmt[]; line: number }
  | { k: 'loop'; body: Stmt[]; line: number }
  | { k: 'fn'; name: string; params: string[]; body: Stmt[]; line: number }
  | { k: 'return'; e: Expr | null; line: number }
  | { k: 'break'; line: number }
  | { k: 'continue'; line: number }
  | { k: 'expr'; e: Expr; line: number };

const PREC: [string[], number][] = [
  [['||'], 1], [['&&'], 2], [['|'], 3], [['^'], 4], [['&'], 5], [['==', '!='], 6], [['<', '<=', '>', '>='], 7], [['<<', '>>'], 8], [['+', '-'], 9], [['*', '/', '%'], 10],
];
const precOf = (op: string) => PREC.find(([ops]) => ops.includes(op))?.[1] ?? -1;

export function parse(src: string): Stmt[] {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const isOp = (v: string) => peek().t === 'op' && peek().v === v;
  const isKw = (v: string) => peek().t === 'kw' && peek().v === v;
  const expect = (v: string) => {
    const t = next();
    if (t.v !== v) throw new SyntaxErr(`expected '${v}' but found '${t.v || 'end of file'}'`, t.line);
    return t;
  };
  const ident = () => {
    const t = next();
    if (t.t !== 'id') throw new SyntaxErr(`expected a name but found '${t.v}'`, t.line);
    return t.v;
  };

  function primary(): Expr {
    const t = next();
    if (t.t === 'num') return { k: 'num', v: t.num!, line: t.line };
    if (t.t === 'str') return { k: 'str', v: t.v, line: t.line };
    if (t.t === 'kw' && (t.v === 'true' || t.v === 'false')) return { k: 'num', v: t.v === 'true' ? 1 : 0, line: t.line };
    if (t.t === 'id') {
      if (isOp('(')) {
        next();
        const args: Expr[] = [];
        if (!isOp(')')) {
          args.push(expr(0));
          while (isOp(',')) { next(); args.push(expr(0)); }
        }
        expect(')');
        return { k: 'call', name: t.v, args, line: t.line };
      }
      return { k: 'var', name: t.v, line: t.line };
    }
    if (t.t === 'op' && t.v === '(') {
      const e = expr(0);
      expect(')');
      return e;
    }
    if (t.t === 'op' && ['-', '!', '~'].includes(t.v)) return { k: 'un', op: t.v, e: primary(), line: t.line };
    throw new SyntaxErr(`unexpected '${t.v || 'end of file'}' in expression`, t.line);
  }
  function expr(minPrec: number): Expr {
    let a = primary();
    for (;;) {
      const t = peek();
      if (t.t !== 'op') break;
      const pr = precOf(t.v);
      if (pr < 0 || pr <= minPrec - 1 || pr < minPrec) break;
      next();
      const b = expr(pr + 1);
      a = { k: 'bin', op: t.v, a, b, line: t.line };
    }
    return a;
  }
  function block(): Stmt[] {
    expect('{');
    const out: Stmt[] = [];
    while (!isOp('}')) {
      if (peek().t === 'eof') throw new SyntaxErr("missing '}'", peek().line);
      out.push(stmt());
    }
    expect('}');
    return out;
  }
  function stmt(): Stmt {
    const t = peek();
    if (isOp(';')) { next(); return stmt(); }
    if (t.t === 'kw') {
      switch (t.v) {
        case 'let': case 'const': {
          next();
          const name = ident();
          expect('=');
          return { k: 'let', name, e: expr(0), cnst: t.v === 'const', line: t.line };
        }
        case 'if': {
          next();
          const c = expr(0);
          const a = block();
          let b: Stmt[] | null = null;
          if (isKw('else')) {
            next();
            b = isKw('if') ? [stmt()] : block();
          }
          return { k: 'if', c, a, b, line: t.line };
        }
        case 'while': { next(); const c = expr(0); return { k: 'while', c, body: block(), line: t.line }; }
        case 'for': {
          next();
          const name = ident();
          if (!isKw('in')) throw new SyntaxErr("expected 'in'", peek().line);
          next();
          const from = expr(0);
          expect('..');
          const to = expr(0);
          return { k: 'for', name, from, to, body: block(), line: t.line };
        }
        case 'loop': next(); return { k: 'loop', body: block(), line: t.line };
        case 'fn': {
          next();
          const name = ident();
          expect('(');
          const params: string[] = [];
          if (!isOp(')')) {
            params.push(ident());
            while (isOp(',')) { next(); params.push(ident()); }
          }
          expect(')');
          return { k: 'fn', name, params, body: block(), line: t.line };
        }
        case 'return': {
          next();
          const e = isOp('}') ? null : expr(0);
          return { k: 'return', e, line: t.line };
        }
        case 'break': next(); return { k: 'break', line: t.line };
        case 'continue': next(); return { k: 'continue', line: t.line };
      }
    }
    if (t.t === 'id' && toks[p + 1]?.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(toks[p + 1].v)) {
      next();
      const op = next().v;
      return { k: 'assign', name: t.v, op, e: expr(0), line: t.line };
    }
    return { k: 'expr', e: expr(0), line: t.line };
  }
  const prog: Stmt[] = [];
  while (peek().t !== 'eof') prog.push(stmt());
  return prog;
}
