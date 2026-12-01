import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { Notice } from "@/components/ui/notice";
import { LEGAL_DRAFTS, type LegalDoc } from "@/lib/domain/legal-drafts";
import { createClient } from "@/lib/supabase/server";

export default async function LegalPage({ params }: { params: Promise<{ locale: Locale; doc: string }> }) {
  const { locale, doc } = await params;
  setRequestLocale(locale);
  if (!(doc in LEGAL_DRAFTS)) notFound();
  const t = await getTranslations("legal");
  const supabase = await createClient();
  const { data } = await supabase.from("terms_versions").select("version").eq("doc_key", doc).eq("is_current", true).maybeSingle();
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-5 pb-24 pt-8 sm:px-8">
        <h1 className="display text-5xl text-tunnel">{t(doc as LegalDoc)}</h1>
        <div className="mt-6"><Notice tone="warn">{t("draft", { version: data?.version ?? "0.1" })}</Notice></div>
        <article lang="he" dir="rtl" className="mt-10 grid gap-9">
          {LEGAL_DRAFTS[doc as LegalDoc].map((s) => (
            <section key={s.heading}>
              <h2 className="text-2xl font-extrabold">{s.heading}</h2>
              <ul className="mt-3 grid list-disc gap-2 ps-6 text-[1.05rem] leading-relaxed">
                {s.points.map((p) => <li key={p}>{p}</li>)}
              </ul>
            </section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
