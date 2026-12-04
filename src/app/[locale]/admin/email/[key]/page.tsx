import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { EmailForm, PreviewFrame, TemplateEditor } from "@/components/email/forms";
import { restoreVersion, saveTemplate, sendTest, toggleTemplate } from "@/lib/actions/email";
import { hasEmailCenter } from "@/lib/data/features";
import { renderEmail, samplePayload, type Content, type Locale as EmailLocale } from "@/lib/email/render";
import { getProfile, isStaff } from "@/lib/session";
import { SITE_URL } from "@/lib/supabase/env";
import { getBrand } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";

const LOCALES = ["he", "ar", "en"] as const;
const NAMES = { he: "עברית", ar: "العربية", en: "English" };
type Version = Content & { version: number; source: string; created_at: string };

/** One template: content in three languages, live preview, versions, test send, on/off. */
export default async function EmailTemplate({ params, searchParams }: { params: Promise<{ locale: Locale; key: string }>; searchParams: Promise<{ l?: string }> }) {
  const { locale, key: slug } = await params;
  // URLs use "-" for "." (paths with a dot skip the locale middleware); keys never contain "-"
  const key = decodeURIComponent(slug).replace(/-/g, ".");
  setRequestLocale(locale);
  if (!(await hasEmailCenter())) notFound();
  const profile = await getProfile();
  if (!isStaff(profile, ["admin", "support"])) notFound();
  const canEdit = isStaff(profile, ["admin"]);
  const l = ((LOCALES as readonly string[]).includes((await searchParams).l ?? "") ? (await searchParams).l : locale) as EmailLocale;
  const t = await getTranslations("emailCenter");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: tpl }, { data: versions }, { data: settings }] = await Promise.all([
    supabase.from("email_templates").select("key, category, audience, essential, marketing, enabled, sender, topic, variables").eq("key", key).maybeSingle(),
    supabase.from("email_template_versions").select("version, source, created_at, subject, preheader, heading, body, cta_label, cta_path").eq("template_key", key).eq("locale", l).order("version", { ascending: false }),
    supabase.from("email_settings").select("reply_to").maybeSingle(),
  ]);
  if (!tpl) notFound();
  const list = (versions ?? []) as Version[];
  const cur = list[0];
  const supportEmail = settings?.reply_to ?? "support@tunnel.co.il";
  const brandVersion = (await getBrand()).version;
  const content: Content = { subject: cur.subject, preheader: cur.preheader, heading: cur.heading, body: cur.body, cta_label: cur.cta_label, cta_path: cur.cta_path };
  return (
    <div className="mx-auto max-w-7xl">
      <Link href="/admin/email" className="text-sm font-semibold text-tunnel underline">{t("back")}</Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-[clamp(1.5rem,3.5vw,2.1rem)] font-extrabold" dir="ltr">{tpl.key}</h1>
        {tpl.essential && <span className="rounded-full bg-tunnel-tint px-3 py-1 text-sm font-semibold text-tunnel">{t("essential")}</span>}
        {tpl.marketing && <span className="rounded-full bg-warn/12 px-3 py-1 text-sm font-semibold text-warn">{t("marketing")}</span>}
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${tpl.enabled ? "bg-ok/12 text-ok" : "bg-ink/6 text-ink-soft"}`} data-enabled={tpl.enabled}>{tpl.enabled ? t("on") : t("off")}</span>
      </div>
      <p className="mt-1 text-sm text-ink-soft">{t(`cat_${tpl.category}`)} · {t(`aud_${tpl.audience}`)} · {t("sender")}: {t(`snd_${tpl.sender}`)}</p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <nav aria-label="language" className="flex gap-2">
          {LOCALES.map((x) => (
            <Link key={x} href={`/admin/email/${slug}?l=${x}`} aria-current={x === l ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ${x === l ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{NAMES[x]}</Link>
          ))}
        </nav>
        {canEdit && (
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <EmailForm action={sendTest} submit={t("sendTest")} ok={t("testQueued")} inline testId="send-test">
              <input type="hidden" name="key" value={tpl.key} /><input type="hidden" name="locale" value={l} />
            </EmailForm>
            {tpl.essential ? <span className="text-sm text-ink-soft">{t("essentialLockedHint")}</span> : (
              <EmailForm action={toggleTemplate} submit={tpl.enabled ? t("disable") : t("enable")} ok={t("toggled")} inline variant={tpl.enabled ? "danger" : "primary"}>
                <input type="hidden" name="key" value={tpl.key} /><input type="hidden" name="enabled" value={String(!tpl.enabled)} />
              </EmailForm>
            )}
          </div>
        )}
      </div>

      <div className="mt-6">
        {canEdit ? (
          <TemplateEditor key={l} templateKey={tpl.key} locale={l} content={content} version={cur.version} variables={tpl.variables} category={tpl.category}
            marketing={tpl.marketing} siteUrl={SITE_URL} supportEmail={supportEmail} brandVersion={brandVersion} action={saveTemplate} />
        ) : (
          <PreviewFrame title={t("previewTitle")} html={renderEmail({ locale: l, content, payload: samplePayload(l), brand: { siteUrl: SITE_URL, supportEmail, version: brandVersion }, marketing: tpl.marketing, category: tpl.category }).html} />
        )}
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-bold">{t("versions")}</h2>
        <ul className="mt-3 divide-y divide-line rounded-[20px] bg-paper ring-1 ring-line" data-testid="versions">
          {list.map((v, i) => (
            <li key={v.version} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <b>{t("version", { n: v.version })}</b>
              <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-semibold">{t(`src_${v.source}`)}</span>
              {i === 0 && <span className="rounded-full bg-ok/12 px-2.5 py-0.5 text-xs font-semibold text-ok">{t("current")}</span>}
              <span className="min-w-0 flex-1 truncate text-ink-soft" dir={l === "en" ? "ltr" : "rtl"}>{v.subject}</span>
              <span className="text-ink-soft">{format.dateTime(new Date(v.created_at), { dateStyle: "short", timeStyle: "short" })}</span>
              {canEdit && i > 0 && (
                <EmailForm action={restoreVersion} submit={v.version === 1 ? t("restoreOriginal") : t("restore")} ok={t("restored")} inline variant="ghost">
                  <input type="hidden" name="key" value={tpl.key} /><input type="hidden" name="locale" value={l} /><input type="hidden" name="version" value={v.version} />
                </EmailForm>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
