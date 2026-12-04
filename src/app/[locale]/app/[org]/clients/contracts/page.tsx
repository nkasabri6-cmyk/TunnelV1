import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CCForm } from "@/components/client-center/cc-form";
import { ClientsNav } from "@/components/client-center/nav";
import { Notice } from "@/components/ui/notice";
import { renewContract } from "@/lib/actions/client-center";
import { hasClientCenter } from "@/lib/data/features";
import { CONTRACT_TONE } from "@/lib/client-center";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Renew = { id: string; title: string; contact_id: string; client: string; ends_on: string; days_left: number; monthly_fee: number | null; auto_renew: boolean; renewed: boolean };
type K = { id: string; title: string; status: string; starts_on: string; ends_on: string | null; monthly_fee: number | null; contact_id: string; contacts: { name: string } | null };

export default async function ContractsPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("cc");
  const format = await getFormatter();
  if (!(await hasClientCenter())) notFound();
  if (!can("clients.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const supabase = await createClient();
  const [renew, all] = await Promise.all([
    supabase.rpc("contracts_to_renew", { p_org: ws.id }),
    supabase.from("contracts").select("id,title,status,starts_on,ends_on,monthly_fee,contact_id,contacts(name)").eq("org_id", ws.id).order("updated_at", { ascending: false }).limit(300),
  ]);
  const toRenew = ((renew.data ?? []) as Renew[]).filter((r) => !r.renewed);
  const rows = (all.data ?? []) as unknown as K[];
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const money = (a: number) => shekelFmt(a, locale);
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("contractsTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("contractsIntro")}</p>
      <ClientsNav slug={ws.slug} active="contracts" />

      <section className="mt-8" aria-labelledby="rn" data-testid="renewals">
        <h2 id="rn" className="text-2xl font-extrabold">{t("renewals")}</h2>
        {toRenew.length === 0 ? <p className="mt-3 text-ink-soft">{t("noRenewals")}</p> : (
          <ul className="mt-4 grid gap-3">
            {toRenew.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line" data-renew={r.title}>
                <div className="min-w-0">
                  <p className="font-bold">{r.title} · <Link href={`/app/${ws.slug}/clients/${r.contact_id}/contracts`} className="text-tunnel hover:underline">{r.client}</Link></p>
                  <p className={`text-sm ${r.days_left < 0 ? "font-semibold text-bad" : "text-ink-soft"}`}>
                    {r.days_left < 0 ? t("endedOn", { date: day(r.ends_on) }) : t("endsIn", { n: r.days_left, date: day(r.ends_on) })}
                    {r.monthly_fee ? ` · ${t("perMonth", { amount: money(r.monthly_fee) })}` : ""}{r.auto_renew ? ` · ${t("autoRenew")}` : ""}
                  </p>
                </div>
                {can("clients.manage") && (
                  <CCForm action={renewContract} submit={t("renew")} size="sm" className="flex items-center gap-2"><input type="hidden" name="id" value={r.id} /></CCForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-12" aria-labelledby="al">
        <h2 id="al" className="text-2xl font-extrabold">{t("allContracts")}</h2>
        {rows.length === 0 ? <p className="mt-3 text-ink-soft">{t("noContracts")}</p> : (
          <ul className="mt-4 divide-y divide-line border-y border-line" data-testid="contracts">
            {rows.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-contract={k.title}>
                <div className="min-w-0">
                  <Link href={`/app/${ws.slug}/clients/${k.contact_id}/contracts#k-${k.id}`} className="font-semibold text-tunnel hover:underline">{k.title}</Link>
                  <p className="text-sm text-ink-soft">{k.contacts?.name} · {day(k.starts_on)}{k.ends_on ? ` – ${day(k.ends_on)}` : ""}</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${CONTRACT_TONE[k.status]}`}>{t(`ks_${k.status}`)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
