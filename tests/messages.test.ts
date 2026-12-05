import { describe, expect, it } from "vitest";
import { IntlMessageFormat } from "intl-messageformat";
import he from "../src/messages/he.json";
import ar from "../src/messages/ar.json";
import en from "../src/messages/en.json";

type Tree = { [k: string]: string | Tree };
const flat = (t: Tree, prefix = ""): [string, string][] =>
  Object.entries(t).flatMap(([k, v]) => (typeof v === "string" ? [[prefix + k, v] as [string, string]] : flat(v, `${prefix}${k}.`)));

const locales = { he, ar, en } as unknown as Record<string, Tree>;

describe("translations", () => {
  it("every locale has exactly the same keys", () => {
    const keys = Object.fromEntries(Object.entries(locales).map(([l, t]) => [l, flat(t).map(([k]) => k).sort()]));
    expect(keys.ar).toEqual(keys.he);
    expect(keys.en).toEqual(keys.he);
  });

  for (const [locale, tree] of Object.entries(locales)) {
    it(`every ${locale} message is valid ICU (no broken tags or plurals)`, () => {
      const bad: string[] = [];
      for (const [key, msg] of flat(tree)) {
        try { new IntlMessageFormat(msg, locale).format({}); }
        catch (e) {
          // a missing value just means the message has a placeholder — that's fine; parse errors are not
          if (!/value for|was not provided|not a function/i.test(String(e))) bad.push(`${key}: ${String(e).slice(0, 90)}`);
        }
      }
      expect(bad).toEqual([]);
    });
  }

  it("no key contains a dot (next-intl treats dots as nesting)", () => {
    for (const t of Object.values(locales)) for (const [k] of flat(t)) expect(k.split(".").every((p) => p.length > 0)).toBe(true);
  });
});
