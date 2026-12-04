import { getTranslations } from "next-intl/server";
import type { Check } from "@/lib/files/preflight";

const TONE = { ok: "text-ok", warn: "text-warn", fail: "text-bad", info: "text-ink-soft" } as const;
const MARK = { ok: "✓", warn: "!", fail: "✕", info: "·" } as const;

/** The automatic check of a print file, line by line. Advice only — a person still checks and approves. */
export async function PreflightBox({ summary, checks }: { summary: keyof typeof TONE; checks: Check[] }) {
  const t = await getTranslations("preflight");
  const v = (c: Check, k: string) => String(c.values?.[k] ?? "");
  return (
    <details className="mt-2 rounded-[12px] bg-canvas px-3 py-2 text-sm ring-1 ring-line" data-preflight={summary}>
      <summary className={`cursor-pointer font-semibold ${TONE[summary]}`}>{t(`summary_${summary}`)}</summary>
      <ul className="mt-2 grid gap-1">
        {checks.map((c) => (
          <li key={c.key} className="flex gap-2" data-check={c.key} data-status={c.status}>
            <span aria-hidden className={`w-4 text-center font-bold ${TONE[c.status]}`}>{MARK[c.status]}</span>
            <span>
              <span className="font-semibold">{t(`k_${c.key}`)}</span>{" "}
              {c.key === "size" && (v(c, "expected") ? t("sizeVs", { found: v(c, "found"), expected: v(c, "expected") }) : v(c, "found"))}
              {c.key === "bleed" && t("bleedVs", { found: v(c, "found"), expected: v(c, "expected") })}
              {c.key === "resolution" && t("dpi", { dpi: v(c, "dpi") })}
              {c.key === "fonts" && (Number(v(c, "missing")) > 0 ? t("fontsMissing", { n: v(c, "missing") }) : t("fontsOk"))}
              {c.key === "color" && <span dir="ltr">{v(c, "mode")}</span>}
              {c.key === "format" && <span dir="ltr">{v(c, "format")}</span>}
              {c.key === "pages" && t("pages", { n: v(c, "pages") })}
              {c.status !== "ok" && c.status !== "info" && t.has(`fix_${c.key}`) && <span className="block text-ink-soft">{t(`fix_${c.key}`)}</span>}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-soft">{t("advice")}</p>
    </details>
  );
}
