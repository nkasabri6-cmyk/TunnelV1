"use client";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { acceptProposal, type SubmitState } from "@/lib/actions/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { Notice } from "@/components/ui/notice";

export type PItem = { id: string; site_id: string; label: string; image: string; dates: string; days: number; list: number; price: number; alternative: boolean; replaces?: string | null; note?: string | null };

/** Customer: compare a company's offer (list price vs offered, alternatives side by side) and accept the chosen sites. */
export function ProposalChooser({ proposal, items, expired, vat }: { proposal: string; items: PItem[]; expired: boolean; vat: boolean }) {
  const t = useTranslations("outdoor");
  const te = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set(items.filter((i) => !i.alternative).map((i) => i.id)));
  const [state, setState] = useState<SubmitState>(null);
  const [pending, start] = useTransition();
  const chosen = items.filter((i) => sel.has(i.id));
  const sub = chosen.reduce((a, i) => a + i.price, 0);
  const list = chosen.reduce((a, i) => a + i.list, 0);
  const dupSite = new Set(chosen.map((i) => i.site_id)).size !== chosen.length;
  const toggle = (i: PItem) => setSel((s) => {
    const n = new Set(s);
    if (n.has(i.id)) n.delete(i.id);
    else { n.add(i.id); if (i.alternative && i.replaces) items.filter((x) => x.site_id === i.replaces && !x.alternative).forEach((x) => n.delete(x.id)); }
    return n;
  });
  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto rounded-[14px] ring-1 ring-line">
        <table className="w-full min-w-[560px] text-sm" data-testid="proposal-compare">
          <thead className="bg-mist"><tr>{["", t("site"), t("datesCol"), t("listCol"), t("offerCol"), t("perDay")].map((h, i) => <th key={i} className="p-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {items.map((i) => (
              <tr key={i.id} className={i.alternative ? "bg-cream/60" : ""}>
                <td className="p-2.5"><input type="checkbox" aria-label={i.label} checked={sel.has(i.id)} disabled={expired} onChange={() => toggle(i)} className="size-5 accent-[var(--color-tunnel)]" /></td>
                <td className="p-2.5"><span className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={i.image} alt="" className="size-10 rounded-[8px] object-cover" />
                  <span>{i.alternative && <span className="me-1 rounded-full bg-ink px-1.5 py-0.5 text-[11px] text-paper">{t("alternative")}</span>}{i.label}{i.note && <span className="block text-xs text-ink-soft">{i.note}</span>}</span></span></td>
                <td className="p-2.5">{i.dates}</td>
                <td className="p-2.5 text-ink-soft">{i.list !== i.price ? <s>{shekel(i.list, locale)}</s> : shekel(i.list, locale)}</td>
                <td className="p-2.5 font-bold">{shekel(i.price, locale)}</td>
                <td className="p-2.5 text-ink-soft">{shekel(Math.round(i.price / Math.max(i.days, 1)), locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p><span className="font-bold">{t("chosenTotal", { price: shekel(sub, locale) })}</span>{vat && <span className="text-sm text-ink-soft"> + {t("vat")}</span>}
          {list > sub && <span className="ms-2 text-sm font-semibold text-ok">{t("youSave", { price: shekel(list - sub, locale) })}</span>}</p>
        {!expired && <button type="button" disabled={pending || chosen.length === 0 || dupSite} onClick={() => start(async () => {
          const r = await acceptProposal(proposal, [...sel]); if (r?.error) setState(r); else { setState(null); router.push(`/orders/${r?.id}`); }
        })} className="h-12 rounded-full bg-tunnel px-6 font-semibold text-paper disabled:opacity-40">{pending ? t("sending") : t("acceptChosen")}</button>}
      </div>
      {dupSite && <p className="text-sm text-wine">{t("oneSiteOnce")}</p>}
      {state?.error && <Notice tone="bad">{t.has(`err_${state.error}`) ? t(`err_${state.error}`, { code: "" }) : te(state.error)}</Notice>}
      <Link href="/outdoor" className="text-sm font-semibold text-tunnel">{t("addMore")}</Link>
    </div>
  );
}
