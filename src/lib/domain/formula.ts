/**
 * 8.25: a small, safe price-formula language — numbers, variables, + - * / ( ), min(), max(), ceil(), floor(), round().
 * Nothing else is accepted, so a vendor's formula can't run code. The database evaluates the same language the same way
 * (public.eval_price_formula) and is the price of record.
 */
export const FORMULA_FUNCS = ["min", "max", "ceil", "floor", "round"] as const;
type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|([a-z_][a-z0-9_]*)|([-+*/(),]))/gy;
  let m: RegExpExecArray | null; let pos = 0;
  const s = src.trim();
  re.lastIndex = 0;
  while (pos < s.length) {
    re.lastIndex = pos; m = re.exec(s);
    if (!m) throw new Error("formula");
    pos = re.lastIndex;
    if (m[1]) out.push({ t: "num", v: Number(m[1]) }); else if (m[2]) out.push({ t: "id", v: m[2] }); else out.push({ t: "op", v: m[3] });
    while (pos < s.length && s[pos] === " ") pos++;
  }
  return out;
}

/** Evaluates a formula; unknown variables, bad syntax or division by zero throw "formula". */
export function evalFormula(src: string, vars: Record<string, number>): number {
  if (src.length > 300) throw new Error("formula");
  const toks = tokenize(src); let i = 0;
  const peek = () => toks[i]; const eat = (v?: string) => { const k = toks[i++]; if (!k || (v && k.v !== v)) throw new Error("formula"); return k; };
  const expr = (): number => { let a = term(); while (peek()?.t === "op" && (peek()!.v === "+" || peek()!.v === "-")) { const o = eat().v; const b = term(); a = o === "+" ? a + b : a - b; } return a; };
  const term = (): number => { let a = unary(); while (peek()?.t === "op" && (peek()!.v === "*" || peek()!.v === "/")) { const o = eat().v; const b = unary(); if (o === "/" && b === 0) throw new Error("formula"); a = o === "*" ? a * b : a / b; } return a; };
  const unary = (): number => (peek()?.t === "op" && peek()!.v === "-" ? (eat(), -unary()) : atom());
  const atom = (): number => {
    const k = eat();
    if (k.t === "num") return k.v;
    if (k.t === "op" && k.v === "(") { const v = expr(); eat(")"); return v; }
    if (k.t === "id") {
      if ((FORMULA_FUNCS as readonly string[]).includes(k.v as string)) {
        eat("("); const args = [expr()]; while (peek()?.v === ",") { eat(","); args.push(expr()); } eat(")");
        switch (k.v) {
          case "min": return Math.min(...args); case "max": return Math.max(...args);
          case "ceil": if (args.length !== 1) throw new Error("formula"); return Math.ceil(args[0]);
          case "floor": if (args.length !== 1) throw new Error("formula"); return Math.floor(args[0]);
          default: if (args.length !== 1) throw new Error("formula"); return Math.sign(args[0]) * Math.round(Math.abs(args[0]));
        }
      }
      if (!(k.v in vars)) throw new Error("formula");
      return vars[k.v as string];
    }
    throw new Error("formula");
  };
  const v = expr();
  if (i !== toks.length || !Number.isFinite(v)) throw new Error("formula");
  return v;
}
