import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { PublicLeadForm } from "@/components/leads/forms";
import { createClient } from "@/lib/supabase/server";

type F = { id: string; org_name: string; org_slug: string; title: string; intro: string | null; ask_email: boolean; ask_message: boolean; thank_you: string | null; logo_url: string | null };

async function load(org: string, form: string) {
  if (!/^[a-z0-9-]{1,60}$/.test(org) || !/^[a-z0-9-]{1,40}$/.test(form)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("lead_form_public", { p_org_slug: org, p_form: form });
  if (error) return null;
  return ((data ?? []) as F[])[0] ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ org: string; form: string }> }): Promise<Metadata> {
  const { org, form } = await params;
  const f = await load(org, form);
  return f ? { title: `${f.title} · ${f.org_name}`, description: f.intro?.slice(0, 160) } : {};
}

/** A business's lead page: a short intro and a form. Every submission becomes a lead in the business's CRM. */
export default async function LeadPage({ params }: { params: Promise<{ locale: Locale; org: string; form: string }> }) {
  const { locale, org, form } = await params;
  setRequestLocale(locale);
  const f = await load(org, form);
  if (!f) notFound();
  const t = await getTranslations("leads");
  return (
    <main id="main" className="min-h-dvh bg-[#351E28] px-5 py-10 text-[#D7EFFF] sm:py-16">
      <div className="mx-auto grid max-w-[1000px] gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:items-start">
        <div>
          <Link href={`/v/${f.org_slug}`} className="inline-flex items-center gap-3 font-bold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {f.logo_url && <img src={f.logo_url} alt="" className="size-12 rounded-full bg-paper object-cover" />}
            {f.org_name}
          </Link>
          <h1 className="mt-8 text-[clamp(2.2rem,6vw,3.6rem)] font-extrabold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere]" dir="auto">{f.title}</h1>
          {f.intro && <p className="mt-5 max-w-[48ch] whitespace-pre-line text-lg opacity-90" dir="auto">{f.intro}</p>}
          <p className="mt-8 text-sm opacity-70">{t("viaTunnel")}</p>
        </div>
        <div className="rounded-[28px] bg-paper p-6 text-ink shadow-[0_30px_80px_-30px_rgba(0,0,0,.5)] sm:p-8">
          <PublicLeadForm form={f.id} askEmail={f.ask_email} askMessage={f.ask_message} />
        </div>
      </div>
    </main>
  );
}
