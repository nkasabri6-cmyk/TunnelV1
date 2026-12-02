/** A query word also matches without attached Hebrew prefixes (ו ה ב ל מ ש כ), the Arabic article (ال، وال، بال، لل) and an English plural "s". */
export function variants(w: string): string[] {
  const out = new Set([w]);
  if (w.length > 3 && /^[והבלמשכ]/.test(w)) out.add(w.slice(1));
  if (w.length > 4 && /^(וה|שה|כש|מה|בה|לה)/.test(w)) out.add(w.slice(2));
  const ar = w.replace(/^(وال|بال|كال|فال|لل|ال)/, ""); if (ar.length > 1 && ar !== w) out.add(ar);
  if (/^[a-z]{4,}s$/.test(w)) out.add(w.slice(0, -1));
  return [...out];
}
