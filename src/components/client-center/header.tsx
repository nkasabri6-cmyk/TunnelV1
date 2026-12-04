import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ClientTabs } from "@/components/client-center/nav";
import { createClient } from "@/lib/supabase/server";

export type ClientRow = { id: string; org_id: string; kind: string; name: string; company: string | null; email: string | null };

/** Loads the client (in this workspace) and renders its title and tabs. */
export async function loadClient(orgId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("contacts").select("id,org_id,kind,name,company,email").eq("id", id).eq("org_id", orgId).maybeSingle();
  if (!data) notFound();
  return data as ClientRow;
}

export async function ClientHeader({ slug, c, active }: { slug: string; c: ClientRow; active: "details" | "contracts" | "plans" | "report" }) {
  const t = await getTranslations("biz");
  return (
    <div className="print:hidden">
      <Link href={`/app/${slug}/clients?kind=${c.kind}`} className="text-sm font-semibold text-tunnel hover:underline">{t("backToContacts")}</Link>
      <h1 className="display mt-3 text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{c.name}</h1>
      {c.company && <p className="mt-1 text-xl">{c.company}</p>}
      <ClientTabs slug={slug} id={c.id} active={active} />
    </div>
  );
}
