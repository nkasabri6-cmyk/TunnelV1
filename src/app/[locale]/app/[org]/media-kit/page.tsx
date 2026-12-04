import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TextArea, TextField } from "@/components/ui/field";
import { KitRows, OpsForm } from "@/components/operations/forms";
import { saveMediaKit } from "@/lib/actions/operations";
import { hasOperations } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Influencer / creator media kit editor. */
export default async function MediaKitEditor({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !(await hasOperations())) notFound();
  const t = await getTranslations("ops");
  const supabase = await createClient();
  const { data } = await supabase.from("media_kits").select("*").eq("org_id", ws.id).maybeSingle();
  const k = (data ?? { headline: "", about: "", audience: [], rates: [], topics: [], brands: [], published: false }) as { headline: string | null; about: string | null; audience: []; rates: []; topics: string[]; brands: string[]; published: boolean };
  return (
    <div className="mx-auto min-w-0 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="display text-5xl text-tunnel">{t("kitTitle")}</h1><p className="mt-2 max-w-[60ch] text-ink-soft">{t("kitSub")}</p></div>
        {k.published && <Link href={`/v/${ws.slug}/kit`} className="font-semibold text-tunnel underline">{t("viewKit")}</Link>}
      </div>
      <OpsForm action={saveMediaKit} submit={t("save")} className="mt-6 grid gap-5" testId="kit-form">
        <input type="hidden" name="org" value={ws.id} />
        <TextField name="headline" label={t("headline")} maxLength={120} defaultValue={k.headline ?? ""} />
        <TextArea name="about" label={t("about")} maxLength={2000} rows={4} defaultValue={k.about ?? ""} />
        <KitRows audience={k.audience} rates={k.rates} />
        <TextField name="topics" label={t("topics")} maxLength={400} defaultValue={k.topics.join(", ")} />
        <TextField name="brands" label={t("brands")} maxLength={800} defaultValue={k.brands.join(", ")} />
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="published" defaultChecked={k.published} className="size-5" />{t("publish")}</label>
      </OpsForm>
    </div>
  );
}
