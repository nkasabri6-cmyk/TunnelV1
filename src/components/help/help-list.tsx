"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";

type Article = { group: string; id: string; q: string; a: string };

/** Help articles grouped by topic, with a filter that searches questions and answers. */
export function HelpList({ articles, groups }: { articles: Article[]; groups: string[] }) {
  const t = useTranslations("help");
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? articles.filter((a) => (a.q + " " + a.a).toLowerCase().includes(s)) : articles;
  }, [q, articles]);
  return (
    <div>
      <label className="block max-w-xl">
        <span className="sr-only">{t("search")}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} data-testid="help-search"
          className="h-12 w-full rounded-full border border-line bg-paper px-5 text-[1.02rem]" />
      </label>
      {shown.length === 0 && <p className="mt-6 text-ink-soft" role="status">{t("noMatch")}</p>}
      <div className="mt-8 grid gap-10">
        {groups.filter((g) => shown.some((a) => a.group === g)).map((g) => (
          <section key={g} aria-labelledby={`g-${g}`}>
            <h2 id={`g-${g}`} className="text-xl font-extrabold">{t(`g_${g}`)}</h2>
            <div className="mt-3 divide-y divide-line border-y border-line">
              {shown.filter((a) => a.group === g).map((a) => (
                <details key={a.id} id={a.id} className="group py-4" data-article={a.id} open={a.id === "how-to-order" && !q}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[1.08rem] font-bold [&::-webkit-details-marker]:hidden">
                    {a.q}<span aria-hidden className="text-tunnel transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 max-w-[68ch] whitespace-pre-line leading-relaxed text-ink-soft">{a.a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
