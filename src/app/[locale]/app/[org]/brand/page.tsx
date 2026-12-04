import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { BrandForm } from "@/components/brand/brand-form";
import { FileList } from "@/components/files/file-list";
import { FileUploader } from "@/components/files/file-uploader";
import { saveBrand } from "@/lib/actions/brand-center";
import { hasBrandCenter } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Brand = { id: string; name: string; colors: string[]; fonts: string[]; voice: string | null; guidelines: string | null; contact_id: string | null; contacts: { name: string } | null };

/** Brand center: the workspace's own brand(s) and, for agencies, each client's brand — colors, fonts, voice, guidelines and files. */
export default async function BrandCenter({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ b?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasBrandCenter())) notFound();
  const t = await getTranslations("brandCenter");
  const supabase = await createClient();
  const { data } = await supabase.from("client_brands").select("id,name,colors,fonts,voice,guidelines,contact_id,contacts(name)").eq("org_id", ws.id).order("contact_id", { nullsFirst: true }).order("name");
  const brands = (data ?? []) as unknown as Brand[];
  const own = brands.filter((b) => !b.contact_id);
  const clients = brands.filter((b) => b.contact_id);
  const manage = can("brand.manage");
  const pick = (await searchParams).b;
  const sel = brands.find((b) => b.id === pick) ?? own[0] ?? clients[0];
  const canEdit = sel && (manage || (!!sel.contact_id && can("clients.manage")));
  const input = "h-11 rounded-[12px] border border-line bg-paper px-3";
  const fields = (b?: Brand) => (
    <>
      <input type="hidden" name="org" value={ws.id} />{b && <input type="hidden" name="id" value={b.id} />}
      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <label className="grid gap-1 text-sm font-semibold">{t("name")}<input name="name" required maxLength={120} defaultValue={b?.name} className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("colors")}<input name="colors" dir="ltr" defaultValue={b?.colors.join(", ")} placeholder="#351E28, #D7EFFF" className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("fonts")}<input name="fonts" dir="auto" defaultValue={b?.fonts.join(", ")} placeholder="Rubik, Heebo" className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("voice")}<input name="voice" maxLength={1000} defaultValue={b?.voice ?? ""} className={input} /></label>
      </div>
      <label className="grid gap-1 text-sm font-semibold">{t("guidelines")}
        <textarea name="guidelines" rows={4} maxLength={4000} defaultValue={b?.guidelines ?? ""} className="rounded-[12px] border border-line bg-paper p-3" /></label>
    </>
  );
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-4xl font-extrabold [overflow-wrap:anywhere] sm:text-5xl">{t("title")}</h1>
      <p className="mt-2 max-w-[70ch] text-ink-soft">{t("lead")}</p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[17rem_minmax(0,1fr)] [&>*]:min-w-0">
        <nav aria-label={t("title")} className="grid content-start gap-5">
          <div>
            <h2 className="text-sm font-bold text-ink-soft">{t("ownBrands")}</h2>
            <ul className="mt-2 grid gap-1">{own.map((b) => <li key={b.id}><BrandLink b={b} on={b.id === sel?.id} slug={ws.slug} /></li>)}</ul>
            {own.length === 0 && <p className="mt-2 text-sm text-ink-soft">{t("noOwn")}</p>}
          </div>
          {clients.length > 0 && (
            <div>
              <h2 className="text-sm font-bold text-ink-soft">{t("clientBrands")}</h2>
              <ul className="mt-2 grid gap-1">{clients.map((b) => <li key={b.id}><BrandLink b={b} on={b.id === sel?.id} slug={ws.slug} sub={b.contacts?.name} /></li>)}</ul>
            </div>
          )}
          {manage && (
            <details className="rounded-[18px] bg-sheet p-4 ring-1 ring-line" data-testid="new-brand" open={own.length === 0}>
              <summary className="cursor-pointer font-semibold">{t("newBrand")}</summary>
              <div className="mt-3"><BrandForm action={saveBrand} submit={t("create")}>{fields()}</BrandForm></div>
            </details>
          )}
        </nav>

        {sel ? (
          <section aria-labelledby="brand-h" data-testid="brand" data-brand={sel.name} className="grid content-start gap-6">
            <header className="rounded-[24px] bg-sheet p-6 ring-1 ring-line">
              <p className="text-sm font-semibold text-ink-soft">{sel.contact_id ? t("clientOf", { name: sel.contacts?.name ?? "" }) : t("ownBrand")}</p>
              <h2 id="brand-h" className="mt-1 text-3xl font-extrabold [overflow-wrap:anywhere]">{sel.name}</h2>
              {sel.colors.length > 0 && (
                <ul className="mt-5 flex flex-wrap gap-3" aria-label={t("colors")}>
                  {sel.colors.map((c) => (
                    <li key={c} className="grid gap-1 text-center text-xs font-semibold" dir="ltr">
                      <span className="block size-16 rounded-[16px] ring-1 ring-line" style={{ background: c }} />{c}
                    </li>
                  ))}
                </ul>
              )}
              <dl className="mt-5 grid gap-3 text-[0.95rem] sm:grid-cols-2">
                <div><dt className="text-ink-soft">{t("fonts")}</dt><dd className="font-semibold">{sel.fonts.length ? sel.fonts.join(" · ") : "—"}</dd></div>
                <div><dt className="text-ink-soft">{t("voice")}</dt><dd className="font-semibold">{sel.voice || "—"}</dd></div>
              </dl>
              {sel.guidelines && <p className="mt-4 max-w-[70ch] whitespace-pre-line border-s-[3px] border-tunnel ps-3" dir="auto">{sel.guidelines}</p>}
            </header>

            <section aria-labelledby="files-h" className="rounded-[24px] p-6 ring-1 ring-line" data-testid="brand-files">
              <h3 id="files-h" className="text-xl font-extrabold">{t("files")}</h3>
              <p className="mt-1 text-sm text-ink-soft">{t("filesHint")}</p>
              <div className="mt-4"><FileList entityType="brand" entityId={sel.id} emptyText={t("noFiles")} /></div>
              {canEdit && <div className="mt-4"><FileUploader target={{ orgId: ws.id, entityType: "brand", entityId: sel.id }} purposes={["general", "document", "reference"]} /></div>}
            </section>

            {canEdit && (
              <details className="rounded-[24px] p-6 ring-1 ring-line" data-testid="edit-brand">
                <summary className="cursor-pointer text-lg font-extrabold">{t("edit")}</summary>
                <div className="mt-4"><BrandForm action={saveBrand} submit={t("save")}>{fields(sel)}</BrandForm></div>
              </details>
            )}
          </section>
        ) : <p className="text-ink-soft">{t("empty")}</p>}
      </div>
    </div>
  );
}

function BrandLink({ b, on, slug, sub }: { b: Brand; on: boolean; slug: string; sub?: string }) {
  return (
    <Link href={`/app/${slug}/brand?b=${b.id}`} aria-current={on ? "page" : undefined}
      className={`flex items-center gap-3 rounded-[14px] px-3 py-2 ${on ? "bg-ink text-paper" : "hover:bg-mist"}`}>
      <span className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse" aria-hidden>
        {(b.colors.length ? b.colors.slice(0, 3) : ["#E6E1DC"]).map((c) => <span key={c} className="block size-4 rounded-full ring-2 ring-paper" style={{ background: c }} />)}
      </span>
      <span className="min-w-0"><span className="block truncate font-semibold">{b.name}</span>{sub && <span className={`block truncate text-xs ${on ? "text-paper/75" : "text-ink-soft"}`}>{sub}</span>}</span>
    </Link>
  );
}
