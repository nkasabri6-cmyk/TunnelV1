import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ContactForm } from "@/components/biz/forms";
import { Notice } from "@/components/ui/notice";
import { CONTACT_KINDS } from "@/lib/data/biz";
import { requireWorkspace } from "@/lib/session";

export default async function NewContactPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ kind?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  if (!can("clients.manage")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const k = (await searchParams).kind;
  const kind = (CONTACT_KINDS as readonly string[]).includes(k ?? "") ? k! : "client";
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/app/${ws.slug}/clients?kind=${kind}`} className="text-sm font-semibold text-tunnel hover:underline">{t("backToContacts")}</Link>
      <h1 className="display mt-3 text-4xl text-tunnel">{t("newContact")}</h1>
      <p className="mt-2 text-ink-soft">{t("newContactIntro")}</p>
      <div className="mt-8">
        <ContactForm orgId={ws.id} orgSlug={ws.slug} value={{ kind, name: "", company: null, email: null, phone: null, tax_id: null, address: null, notes: null, source: "direct", lead_stage: kind === "lead" ? "new" : null, tags: [] }} />
      </div>
    </div>
  );
}
