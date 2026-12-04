import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { CCForm } from "@/components/client-center/cc-form";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { addActivity, createPortalLink, deleteBrand, revokePortal, saveBrand } from "@/lib/actions/client-center";
import { splitEvent } from "@/lib/client-center";
import { shekelFmt } from "@/lib/domain/documents";
import { createClient } from "@/lib/supabase/server";

type Act = { id: string; kind: string; body: string; happened_at: string; profiles: { full_name: string | null } | null };
type Item = { at: string; kind: string; title: string; detail?: string; href?: string };

/** Client center blocks on the client page: portal link, deals, brands, unified activity timeline. */
export async function ClientExtras({ orgId, slug, contactId, can, locale }: { orgId: string; slug: string; contactId: string; can: (p: string) => boolean; locale: string }) {
  const t = await getTranslations("cc");
  const tb = await getTranslations("biz");
  const format = await getFormatter();
  const supabase = await createClient();
  const manage = can("clients.manage");
  const [acts, docs, deals, brands, portal, pays] = await Promise.all([
    supabase.from("contact_activities").select("id,kind,body,happened_at,profiles(full_name)").eq("contact_id", contactId).order("happened_at", { ascending: false }).limit(60),
    supabase.from("biz_documents").select("id,kind,number,status,issue_date,total").eq("client_id", contactId).order("issue_date", { ascending: false }).limit(30),
    supabase.from("deals").select("id,title,value,stage,expected_close").eq("contact_id", contactId).order("created_at", { ascending: false }),
    supabase.from("client_brands").select("id,name,colors,voice").eq("contact_id", contactId).order("name"),
    supabase.from("portal_links").select("created_at,expires_at,last_seen_at").eq("contact_id", contactId).is("revoked_at", null).gt("expires_at", new Date().toISOString()).maybeSingle(),
    can("finance.view") ? supabase.from("doc_payments").select("amount,paid_on,biz_documents!inner(number,client_id)").eq("biz_documents.client_id", contactId).limit(30) : Promise.resolve({ data: [] }),
  ]);
  const money = (a: number) => shekelFmt(a, locale);
  const when = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", year: "numeric" });
  const items: Item[] = [
    ...((acts.data ?? []) as unknown as Act[]).map((a) => {
      if (a.kind !== "system") return { at: a.happened_at, kind: a.kind, title: a.body, detail: a.profiles?.full_name ?? undefined };
      const e = splitEvent(a.body);
      return { at: a.happened_at, kind: "system", title: t(`ev_${e.event}`), detail: e.detail || undefined };
    }),
    ...(docs.data ?? []).map((d) => ({ at: d.issue_date, kind: "document", title: `${tb(`doc_${d.kind}`)} ${d.number} · ${tb(`dstatus_${d.status}`)}`, detail: money(d.total), href: `/app/${slug}/documents/${d.id}` })),
    ...((pays.data ?? []) as unknown as { amount: number; paid_on: string; biz_documents: { number: number } }[]).map((p) => ({ at: p.paid_on, kind: "payment", title: t("evPayment", { n: p.biz_documents.number }), detail: money(p.amount) })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50);
  const open = (deals.data ?? []).filter((d) => !["won", "lost"].includes(d.stage));
  return (
    <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_22rem] [&>*]:min-w-0">
      <section aria-labelledby="tl">
        <h2 id="tl" className="text-2xl font-extrabold">{t("timeline")}</h2>
        {manage && (
          <CCForm action={addActivity} submit={t("addToTimeline")} className="mt-4 grid gap-3 rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line" testId="activity-form" reset>
            <input type="hidden" name="org" value={orgId} /><input type="hidden" name="contact" value={contactId} />
            <SelectField id="act-kind" name="kind" label={t("activityKind")} defaultValue="call">
              {["call", "meeting", "note", "email", "whatsapp"].map((k) => <option key={k} value={k}>{t(`ak_${k}`)}</option>)}
            </SelectField>
            <TextArea id="act-body" name="body" label={t("whatHappened")} required maxLength={2000} rows={2} />
          </CCForm>
        )}
        {items.length === 0 ? <p className="mt-4 text-ink-soft">{t("noTimeline")}</p> : (
          <ol className="mt-5 grid gap-0 border-s-2 border-line ps-5" data-testid="timeline">
            {items.map((i, n) => (
              <li key={n} className="relative pb-5" data-kind={i.kind}>
                <span aria-hidden className={`absolute -start-[1.72rem] top-1.5 size-3 rounded-full ring-4 ring-canvas ${i.kind === "system" ? "bg-tunnel" : i.kind === "payment" ? "bg-ok" : "bg-[#8f97e3]"}`} />
                <p className="text-xs text-ink-soft">{when(i.at)} · {t(`tk_${i.kind}`)}</p>
                {i.href ? <Link href={i.href} className="font-semibold text-tunnel hover:underline">{i.title}</Link> : <p className="whitespace-pre-line font-semibold" dir="auto">{i.title}</p>}
                {i.detail && <p className="text-sm text-ink-soft">{i.detail}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <aside className="grid content-start gap-8">
        <section className="rounded-[var(--radius-panel)] bg-sky/40 p-5" data-testid="portal-box">
          <h2 className="text-lg font-extrabold">{t("portalTitle")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("portalExplain")}</p>
          {portal.data ? (
            <p className="mt-3 text-sm font-semibold" data-portal="active">{t("portalActive", { date: when(portal.data.expires_at) })}{portal.data.last_seen_at ? ` · ${t("lastSeen", { date: when(portal.data.last_seen_at) })}` : ""}</p>
          ) : <p className="mt-3 text-sm font-semibold" data-portal="none">{t("portalNone")}</p>}
          {manage && (
            <div className="mt-3 grid gap-2">
              <CCForm action={createPortalLink} submit={portal.data ? t("portalReplace") : t("portalCreate")} size="sm" className="grid gap-2" testId="portal-create">
                <input type="hidden" name="contact" value={contactId} />
              </CCForm>
              {portal.data && <CCForm action={revokePortal} submit={t("portalRevoke")} size="sm" variant="ghost" className="flex items-center gap-2"><input type="hidden" name="contact" value={contactId} /></CCForm>}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-baseline justify-between gap-2"><h2 className="text-lg font-extrabold">{t("deals")}</h2><Link href={`/app/${slug}/clients/pipeline`} className="text-sm font-semibold text-tunnel hover:underline">{t("toPipeline")}</Link></div>
          {(deals.data ?? []).length === 0 ? <p className="mt-2 text-sm text-ink-soft">{t("noDeals")}</p> : (
            <ul className="mt-2 divide-y divide-line border-y border-line text-sm">
              {(deals.data ?? []).map((d) => (
                <li key={d.id} className="flex justify-between gap-3 py-2.5"><span className="font-semibold">{d.title}</span><span className="text-end"><span className="tabular-nums">{money(d.value)}</span><span className="block text-xs text-ink-soft">{t(`st_${d.stage}`)}</span></span></li>
              ))}
            </ul>
          )}
          {open.length > 0 && <p className="mt-2 text-sm text-ink-soft">{t("openDeals", { n: open.length })}</p>}
        </section>

        <section data-testid="brands">
          <h2 className="text-lg font-extrabold">{t("brands")}</h2>
          {(brands.data ?? []).length === 0 ? <p className="mt-2 text-sm text-ink-soft">{t("noBrands")}</p> : (
            <ul className="mt-2 grid gap-3">
              {(brands.data ?? []).map((b) => (
                <li key={b.id} className="rounded-[14px] bg-sheet p-3 ring-1 ring-line" data-brand={b.name}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{b.name}</span>
                    <span className="flex gap-1">{(b.colors as string[]).map((c) => <span key={c} title={c} className="size-5 rounded-full ring-1 ring-line" style={{ background: c }} />)}</span>
                  </div>
                  {b.voice && <p className="mt-1 text-sm text-ink-soft">{b.voice}</p>}
                  {manage && <CCForm action={deleteBrand} submit={t("remove")} size="sm" variant="ghost" className="mt-1 flex items-center"><input type="hidden" name="id" value={b.id} /></CCForm>}
                </li>
              ))}
            </ul>
          )}
          {manage && (
            <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-tunnel">{t("addBrand")}</summary>
              <CCForm action={saveBrand} submit={t("saveBrand")} className="mt-3 grid gap-3" testId="brand-form" reset>
                <input type="hidden" name="org" value={orgId} /><input type="hidden" name="contact" value={contactId} />
                <TextField id="brand-name" name="name" label={t("brandName")} required maxLength={120} />
                <TextField id="brand-colors" name="colors" label={t("brandColors")} placeholder="#351E28, #D7EFFF" dir="ltr" />
                <TextArea id="brand-voice" name="voice" label={t("brandVoice")} maxLength={1000} rows={2} />
              </CCForm>
            </details>
          )}
        </section>
      </aside>
    </div>
  );
}
