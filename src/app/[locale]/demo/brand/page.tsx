import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { STORE_FONTS } from "@/lib/fonts";
import { Wordmark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { IconHeart, IconSearch, IconStar } from "@/components/ui/icons";
import { setBrand } from "@/lib/actions/brand";
import { getBrand } from "@/lib/brand";
import { IS_DEMO } from "@/lib/demo/config";

export const metadata: Metadata = { title: "Brand", robots: { index: false, follow: false } };

const PALETTE = [
  { key: "cassis", hex: "#351E28", name: "Cassis", text: "#FFFFFF", ratio: "15.3", role: "r_cassis" },
  { key: "sky", hex: "#D7EFFF", name: "Cool Blue", text: "#351E28", ratio: "12.9", role: "r_sky" },
  { key: "wasabi", hex: "#E9F056", name: "Wasabi", text: "#351E28", ratio: "12.5", role: "r_wasabi" },
  { key: "topaze", hex: "#FF5C34", name: "Orange Topaze", text: "#351E28", ratio: "5.0", role: "r_topaze", deep: "#C73E1D" },
  { key: "sauge", hex: "#AEB8A0", name: "Vert Sauge", text: "#351E28", ratio: "7.4", role: "r_sauge" },
  { key: "white", hex: "#FFFFFF", name: "White / neutrals", text: "#21151B", ratio: "16.8", role: "r_white" },
];
const FILES = ["wordmark.svg", "wordmark-blue.svg", "wordmark-on-blue.svg", "wordmark-on-cassis.svg", "mono-black.svg", "mono-white.svg", "icon.svg", "icon-blue.svg", "icon-1024.png", "apple-touch-icon.png", "favicon.svg", "favicon-32.png", "social-avatar.png", "social-cover.png", "email-wordmark.png"];

/** Hero in miniature, rendered inside a brand scope (v1 or v2) for the side-by-side comparison. */
async function MiniHero({ version }: { version: "v1" | "v2" }) {
  const t = await getTranslations("brandLab");
  return (
    <div data-brand={version} className="overflow-hidden rounded-[22px] bg-paper ring-1 ring-line">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="text-tunnel"><Wordmark className="h-6 w-auto" /></span>
        <span className="flex gap-2"><span className="size-8 rounded-full bg-mist" /><span className="size-8 rounded-full bg-mist" /></span>
      </div>
      <div className="grid gap-4 p-5">
        <p className="text-2xl font-extrabold leading-tight text-tunnel">{t("heroLine")}</p>
        <div className="flex items-center gap-2 rounded-full bg-paper p-1.5 ring-1 ring-line">
          <IconSearch className="ms-2 size-5 text-ink-soft" /><span className="flex-1 text-sm text-ink-soft">{t("heroSearch")}</span>
          <span className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-on-accent">{t("search")}</span>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-ink px-3 py-1.5 font-semibold text-paper">{t("m_all")}</span>
          {["m_print", "m_design", "m_photo"].map((k) => <span key={k} className="rounded-full px-3 py-1.5 ring-1 ring-line">{t(k)}</span>)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[0, 1].map((i) => (
            <div key={i}>
              <div className="relative aspect-[4/3] rounded-[16px] bg-cream">
                {i === 0 && <span className="absolute start-2 top-2 rounded-full bg-wine px-2 py-0.5 text-xs font-bold text-paper">{t("tag_offer")}</span>}
              </div>
              <p className="mt-2 text-sm font-bold">{t("product")}</p>
              <p className="text-sm"><b>{t("from")} ₪75</b></p>
            </div>
          ))}
        </div>
        <span className="inline-flex h-11 items-center justify-center rounded-full bg-tunnel font-semibold text-paper">{t("b_primary")}</span>
      </div>
    </div>
  );
}

export default async function BrandLab({ params }: { params: Promise<{ locale: Locale }> }) {
  if (!IS_DEMO) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("brandLab");
  const brand = await getBrand();
  const h2 = "text-[1.6rem] font-extrabold tracking-[-0.01em] sm:text-[2rem]";
  const block = "rounded-[22px] bg-paper p-5 ring-1 ring-line";
  const label = "text-sm font-semibold text-ink-soft";
  const months = [12, 18, 15, 24, 31, 28];
  return (
    <main id="main" className="mx-auto max-w-6xl px-5 pt-8 pb-28">
      <Link href="/demo" className="text-sm font-semibold text-tunnel underline">Demo Center</Link>
      <h1 className="mt-3 display text-[clamp(2.2rem,6vw,3.8rem)] text-tunnel">{t("title")}</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-ink-soft">{t("sub")}</p>

      {/* switches */}
      <form action={setBrand} className="mt-6 flex flex-wrap items-center gap-3 rounded-[22px] bg-cream p-4" data-testid="brand-switch">
        <span className="font-semibold">{t("showing")}:</span>
        {(["v1", "v2"] as const).map((v) => (
          <button key={v} name="version" value={v} aria-pressed={brand.version === v}
            className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ${brand.version === v ? "bg-tunnel text-paper ring-tunnel" : "bg-paper ring-line"}`}>{t(v)}</button>
        ))}
      </form>

      {/* before / after */}
      <section className="mt-12" aria-labelledby="cmp">
        <h2 id="cmp" className={h2}>{t("compare")}</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <div><p className={`${label} mb-2`}>{t("v1")}</p><MiniHero version="v1" /></div>
          <div><p className={`${label} mb-2`}>{t("v2")}</p><MiniHero version="v2" /></div>
        </div>
      </section>

      {/* the logo, recoloured */}
      <section className="mt-14" aria-labelledby="logo">
        <h2 id="logo" className={h2}>{t("logoTitle")}</h2>
        <p className="mt-2 max-w-[70ch] text-ink-soft">{t("logoWhy")}</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3" data-testid="logo-versions">
          {([["wordmark.svg", "onWhite", "#FFFFFF"], ["wordmark-on-blue.svg", "onBlue", "#FFFFFF"], ["wordmark-on-cassis.svg", "onCassis", "#FFFFFF"]] as const).map(([f, k, bg]) => (
            <figure key={f} className="grid min-h-44 place-items-center gap-3 rounded-[20px] p-6 ring-1 ring-line" style={{ background: bg }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/brand/v2/${f}`} alt={`TUNNEL — ${t(k)}`} className="h-20 w-auto max-w-full" />
              <figcaption className={label}>{t(k)}</figcaption>
            </figure>
          ))}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr_1.4fr]">
          <figure className="flex items-center justify-center gap-5 rounded-[20px] bg-mist p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/v2/icon-512.png" alt={`TUNNEL — ${t("appIcon")}`} className="size-24" />{/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/v2/icon-blue-512.png" alt={`TUNNEL — ${t("appIcon")} 2`} className="size-24" />
            <figcaption className="sr-only">{t("appIcon")}</figcaption>
          </figure>
          <figure className="flex flex-wrap items-center justify-center gap-4 rounded-[20px] bg-mist p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/v2/favicon.svg" alt="" className="size-4" />{/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/v2/favicon.svg" alt="" className="size-8" />{/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/v2/mono-black.svg" alt="" className="h-7 w-auto" />
            <span className="rounded-md bg-black p-1.5">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/v2/mono-white.svg" alt="" className="h-5 w-auto" /></span>
            <figcaption className={`${label} w-full text-center`}>{t("favicon")} · {t("mono")}</figcaption>
          </figure>
          <figure className="flex items-center justify-center gap-4 rounded-[20px] bg-mist p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/v2/social-avatar.png" alt="" className="size-16 rounded-full" />{/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/v2/social-cover.png" alt="" className="h-16 w-auto rounded-md" />
            <figcaption className="sr-only">{t("social")}</figcaption>
          </figure>
        </div>
        <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-tunnel">{t("files")}</summary>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm" dir="ltr">{FILES.map((f) => <li key={f}><a href={`/brand/v2/${f}`} download className="rounded-full bg-mist px-3 py-1 hover:bg-line">{f}</a></li>)}</ul>
        </details>
      </section>

      {/* palette */}
      <section className="mt-14" aria-labelledby="pal">
        <h2 id="pal" className={h2}>{t("palette")}</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PALETTE.map((c) => (
            <li key={c.key} className="overflow-hidden rounded-[20px] ring-1 ring-line">
              <div className="flex h-28 items-end justify-between p-4" style={{ background: c.hex, color: c.text }}>
                <span className="text-lg font-extrabold">{c.name}</span><span className="text-sm font-semibold" dir="ltr">{c.hex}</span>
              </div>
              <div className="grid gap-1 bg-paper p-4 text-sm">
                <p>{t(c.role)}</p>
                <p className="text-ink-soft">{t("contrast")}: <span dir="ltr">{c.ratio}:1</span>{c.deep && <> · <span dir="ltr" className="font-semibold" style={{ color: c.deep }}>{c.deep}</span></>}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* typography */}
      <section className="mt-14" aria-labelledby="typ">
        <h2 id="typ" className={h2}>{t("type")}</h2>
        <p className="mt-2 max-w-[70ch] text-ink-soft">{t("typeNote")}</p>
        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          <div className={block} data-font="rubik">
            <p className="text-[2.4rem] font-extrabold leading-none" style={{ fontFamily: "var(--font-sans)" }}>Aa אב أب</p>
            <p className="mt-3 text-sm">{t("f_rubik")}</p>
          </div>
          <div className={block} data-font="titan">
            <p className="text-[2.4rem] leading-none text-tunnel" style={{ fontFamily: "var(--font-marquee)" }} dir="ltr">Everything Marketing.</p>
            <p className="mt-3 text-sm">{t("f_titan")}</p>
          </div>
          <div className={block} data-font="oswald">
            <p className="text-[2.4rem] font-semibold leading-none" style={{ fontFamily: "var(--font-label)" }} dir="ltr">1,250 · 48H</p>
            <p className="mt-2 text-xs font-medium uppercase tracking-[0.09em]" style={{ fontFamily: "var(--font-label)" }} dir="ltr">Workspace · Marketplace</p>
            <p className="mt-3 text-sm">{t("f_oswald")}</p>
          </div>
        </div>
        <p className="mt-3 text-sm text-ink-soft">{t("f_fallback")}</p>
        <div className={`${block} mt-5 grid gap-4`}>
          <p className="display text-[clamp(2.4rem,6vw,4rem)] text-tunnel">{t("t_display")}</p>
          <p className="text-[1.4rem] font-bold">{t("t_h2")}</p>
          <p className="max-w-[60ch] text-base leading-relaxed">{t("t_body")}</p>
        </div>
        <h3 className="mt-10 text-xl font-extrabold">{t("storeFonts")}</h3>
        <p className="mt-1 max-w-[70ch] text-ink-soft">{t("storeFontsNote")}</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="store-fonts">
          {STORE_FONTS.map((f) => (
            <li key={f.slug} className="rounded-[16px] p-4 ring-1 ring-line">
              <link rel="stylesheet" href={`/fonts/${f.slug}/font.css`} precedence="default" />
              <p className="text-[1.7rem] leading-tight" style={{ fontFamily: `"${f.family}", var(--font-sans)` }} dir={f.script === "latin" ? "ltr" : "rtl"}>{f.script === "he" ? "חנות יפה" : f.script === "ar" ? "متجر جميل" : "Beautiful store"}</p>
              <p className="mt-1 text-xs text-ink-soft" dir="ltr">{f.family.replace(" Variable", "")}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* components */}
      <section className="mt-14" aria-labelledby="sys">
        <h2 id="sys" className={h2}>{t("system")}</h2>
        <p className="mt-2 max-w-[70ch] text-ink-soft">{t("tokens")}</p>
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <div className={block}><p className={label}>{t("buttons")}</p>
            <div className="mt-3 flex flex-wrap gap-3"><Button>{t("b_primary")}</Button><Button variant="accent">{t("b_accent")}</Button><Button variant="quiet">{t("b_quiet")}</Button><Button variant="ghost">{t("b_ghost")}</Button><Button disabled>{t("b_primary")}</Button></div>
          </div>
          <div className={block}><p className={label}>{t("fields")}</p>
            <label className="mt-3 grid gap-1.5 font-semibold">{t("f_name")}
              <input defaultValue="TUNNEL" className="h-11 rounded-[var(--radius-field)] border border-line bg-paper px-3.5 font-normal" /><span className="text-sm font-normal text-ink-soft">{t("f_hint")}</span></label>
            <label className="mt-3 grid gap-1.5 font-semibold">{t("f_name")}
              <input defaultValue="T" aria-invalid className="h-11 rounded-[var(--radius-field)] border border-bad bg-paper px-3.5 font-normal" /><span className="text-sm font-normal text-bad">{t("f_error")}</span></label>
          </div>
          <div className={block}><p className={label}>{t("tags")}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
              <span className="rounded-full bg-wine px-3 py-1 text-paper">{t("tag_offer")}</span>
              <span className="rounded-full bg-wasabi px-3 py-1 text-cassis">{t("tag_new")}</span>
              <span className="rounded-full bg-cream-brand px-3 py-1 text-tunnel">{t("tag_fast")}</span>
              <span className="rounded-full bg-sauge-tint px-3 py-1 text-ink">✓ {t("tag_verified")}</span>
            </div>
          </div>
          <div className={block}><p className={label}>{t("menus")}</p>
            <nav className="mt-3 flex flex-wrap gap-2 text-sm font-semibold" aria-label={t("menus")}>
              <span className="rounded-full bg-ink px-4 py-2 text-paper">{t("m_all")}</span>
              {["m_print", "m_design", "m_photo"].map((k) => <span key={k} className="rounded-full px-4 py-2 ring-1 ring-line">{t(k)}</span>)}
            </nav>
            <div className="mt-4 flex gap-6 border-b border-line text-sm font-semibold">
              <span className="border-b-2 border-tunnel pb-2 text-tunnel">{t("m_print")}</span><span className="pb-2 text-ink-soft">{t("m_design")}</span><span className="pb-2 text-ink-soft">{t("m_photo")}</span>
            </div>
          </div>
          <div className={block}><p className={label}>{t("cards")}</p>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <div>
                <div className="relative aspect-[4/3] rounded-[16px] bg-cream"><span className="absolute end-2 top-2 grid size-8 place-items-center rounded-full bg-paper/90"><IconHeart className="size-4" /></span>
                  <span className="absolute start-2 top-2 rounded-full bg-wine px-2 py-0.5 text-xs font-bold text-paper">{t("tag_offer")}</span></div>
                <p className="mt-2 font-bold leading-snug">{t("product")}</p><p className="text-sm"><b>{t("from")} ₪75</b> <span className="text-ink-soft">· 3d</span></p>
              </div>
              <div className="grid content-start gap-2">
                <div className="h-16 rounded-[14px] bg-sky" />
                <div className="-mt-8 ms-3 size-12 rounded-[14px] bg-tunnel ring-4 ring-paper" />
                <p className="font-bold">{t("business")}</p><p className="text-sm text-ink-soft">{t("businessLine")}</p>
                <p className="flex items-center gap-1 text-sm"><IconStar className="size-4" /> 4.9 (128)</p>
              </div>
            </div>
          </div>
          <div className="overflow-hidden rounded-[22px] p-6" style={{ background: "var(--color-tunnel)" }}><p className="text-sm font-semibold text-paper/70">{t("banner")}</p>
            <p className="mt-2 text-2xl font-extrabold leading-tight text-paper">{t("bannerLine")}</p>
            <span className="mt-4 inline-flex h-11 items-center rounded-full bg-accent px-5 font-bold text-on-accent">{t("b_primary")}</span>
          </div>
          <div className={block}><p className={label}>{t("table")}</p>
            <table className="mt-3 w-full text-sm"><thead className="text-ink-soft"><tr>{["col_order", "col_client", "col_total", "col_status"].map((h) => <th key={h} className="py-2 text-start font-semibold">{t(h)}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {[["TN-3017", "st_new", "bg-tunnel-tint text-tunnel"], ["TN-3012", "st_prod", "bg-cream-brand text-tunnel"], ["TN-3007", "st_done", "bg-sauge-tint text-ink"]].map(([n, st, c]) => (
                  <tr key={n}><td className="py-2.5 font-semibold" dir="ltr">{n}</td><td>{t("business")}</td><td dir="ltr">₪1,180</td><td><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{t(st)}</span></td></tr>
                ))}
              </tbody></table>
          </div>
          <div className={block}><p className={label}>{t("chart")}</p>
            <p className="mt-2 font-semibold">{t("chartTitle")}</p>
            <div className="mt-3 flex h-32 items-end gap-3" role="img" aria-label={t("chartTitle")}>
              {months.map((m, i) => <span key={i} className={`flex-1 rounded-t-[6px] ${i === months.length - 2 ? "bg-tunnel" : "bg-sky"}`} style={{ height: `${(m / 31) * 100}%` }} />)}
            </div>
          </div>
          <div className={block}><p className={label}>{t("modal")}</p>
            <div className="mt-3 rounded-[20px] bg-paper p-5 shadow-[var(--shadow-float)] ring-1 ring-line" role="dialog" aria-label={t("modalTitle")}>
              <p className="text-lg font-bold">{t("modalTitle")}</p><p className="mt-1 text-ink-soft">{t("modalBody")}</p>
              <div className="mt-4 flex gap-2"><Button size="sm">{t("b_primary")}</Button><Button size="sm" variant="ghost">{t("b_ghost")}</Button></div>
            </div>
          </div>
          <div className={`${block} grid gap-2`}><p className={label}>{t("notices")}</p>
            <Notice tone="ok">{t("n_ok")}</Notice><Notice tone="warn">{t("n_warn")}</Notice><Notice tone="bad">{t("n_bad")}</Notice>
          </div>
          <div className={block}><p className={label}>{t("loading")}</p>
            <div className="mt-3 grid grid-cols-3 gap-3" aria-busy="true">
              {[0, 1, 2].map((i) => <div key={i} className="grid gap-2"><div className="aspect-square animate-pulse rounded-[14px] bg-mist motion-reduce:animate-none" /><div className="h-3 w-3/4 animate-pulse rounded bg-mist motion-reduce:animate-none" /></div>)}
            </div>
          </div>
          <div className={`${block} grid justify-items-center gap-3 text-center`}><p className={`${label} justify-self-start`}>{t("empty")}</p>
            <svg viewBox="0 0 120 90" className="h-20 w-auto" aria-hidden><path d="M20 88 V50 A40 40 0 0 1 100 50 V88" fill="none" stroke="var(--color-tunnel)" strokeWidth="10" strokeLinecap="round" /><circle cx="60" cy="66" r="7" fill="var(--color-topaze)" /></svg>
            <p className="max-w-[40ch] text-ink-soft">{t("emptyLine")}</p><Button variant="quiet" size="sm">{t("explore")}</Button>
          </div>
          <div className={block}><p className={label}>{t("motion")}</p><p className="mt-2 text-ink-soft">{t("motionLine")}</p></div>
        </div>
      </section>
    </main>
  );
}
