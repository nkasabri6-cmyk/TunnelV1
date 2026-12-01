import { headers } from "next/headers";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { InviteForm } from "@/components/workspace/invite-form";
import { CopyButton } from "@/components/workspace/copy-button";
import { changeMemberRole, removeMember, revokeInvitation } from "@/lib/actions/workspace";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/supabase/env";

type Role = { id: string; key: string; name: string; permissions: string[]; is_system: boolean };
type Member = { user_id: string; role_id: string; profiles: { full_name: string | null; email: string } | null };

export default async function TeamPage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("team");
  const tr = await getTranslations("roles");
  const tp = await getTranslations("permissions");
  const format = await getFormatter();
  if (!can("members.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;

  const supabase = await createClient();
  const manage = can("members.manage");
  const isOwner = ws.role_key === "owner";
  const [{ data: roles }, { data: members }, { data: perms }, invites] = await Promise.all([
    supabase.from("org_roles").select("id,key,name,permissions,is_system").eq("org_id", ws.id).order("created_at"),
    supabase.from("memberships").select("user_id,role_id,profiles(full_name,email)").eq("org_id", ws.id),
    supabase.from("permissions").select("key,module").order("module"),
    manage
      ? supabase.from("invitations").select("id,email,role_id,token,expires_at").eq("org_id", ws.id).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString())
      : Promise.resolve({ data: [] as { id: string; email: string; role_id: string; token: string; expires_at: string }[] }),
  ]);
  const roleList = (roles ?? []) as Role[];
  const label = (r: Role) => (r.is_system && tr.has(r.key) ? tr(r.key) : r.name);
  const assignable = roleList.filter((r) => isOwner || r.key !== "owner");
  const h = await headers();
  const origin = h.get("host") ? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}${locale === "he" ? "" : `/${locale}`}` : SITE_URL;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl text-tunnel">{t("title")}</h1>
      <p className="mt-3 max-w-[62ch] text-ink-soft">{t("sub")}</p>

      {manage && (
        <section aria-labelledby="invite" className="mt-10 rounded-[var(--radius-panel)] bg-sheet p-6 ring-1 ring-line sm:p-8">
          <h2 id="invite" className="mb-5 text-xl font-extrabold">{t("inviteTitle")}</h2>
          <InviteForm orgId={ws.id} origin={origin} roles={assignable.filter((r) => r.key !== "owner" || isOwner).map((r) => ({ id: r.id, label: label(r) }))} />
        </section>
      )}

      {manage && (invites.data?.length ?? 0) > 0 && (
        <section aria-labelledby="pending" className="mt-10">
          <h2 id="pending" className="text-xl font-extrabold">{t("pendingTitle")}</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {invites.data!.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="grid">
                  <span className="font-semibold" dir="ltr">{i.email}</span>
                  <span className="text-sm text-ink-soft">
                    {label(roleList.find((r) => r.id === i.role_id)!)} · {t("expires", { date: format.dateTime(new Date(i.expires_at), { dateStyle: "medium" }) })}
                  </span>
                </span>
                <span className="flex gap-2">
                  <CopyButton text={`${origin}/invite/${i.token}`} />
                  <form action={revokeInvitation}><input type="hidden" name="invitation_id" value={i.id} /><button className={buttonClass("danger", "sm")}>{t("revoke")}</button></form>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="members" className="mt-10">
        <h2 id="members" className="text-xl font-extrabold">{t("membersTitle")}</h2>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {((members ?? []) as unknown as Member[]).map((m) => {
            const role = roleList.find((r) => r.id === m.role_id)!;
            const self = m.user_id === profile.id;
            const editable = manage && !self && (isOwner || role.key !== "owner");
            return (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <span className="grid">
                  <span className="font-bold">{m.profiles?.full_name ?? m.profiles?.email} {self && <span className="font-normal text-ink-soft">{t("you")}</span>}</span>
                  <span className="text-sm text-ink-soft" dir="ltr">{m.profiles?.email}</span>
                </span>
                {editable ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <form action={changeMemberRole} className="flex items-center gap-2">
                      <input type="hidden" name="org_id" value={ws.id} /><input type="hidden" name="user_id" value={m.user_id} />
                      <label className="sr-only" htmlFor={`role-${m.user_id}`}>{t("inviteRole")}</label>
                      <select id={`role-${m.user_id}`} name="role_id" defaultValue={m.role_id} className="h-9 rounded-[var(--radius-field)] border border-line bg-sheet px-2">
                        {assignable.map((r) => <option key={r.id} value={r.id}>{label(r)}</option>)}
                      </select>
                      <button className={buttonClass("quiet", "sm")}>{t("save")}</button>
                    </form>
                    <form action={removeMember}><input type="hidden" name="org_id" value={ws.id} /><input type="hidden" name="user_id" value={m.user_id} /><button className={buttonClass("danger", "sm")}>{t("remove")}</button></form>
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <span className="rounded-full bg-tunnel-tint px-3 py-1 text-sm font-semibold text-tunnel">{label(role)}</span>
                    {self && role.key !== "owner" && (
                      <form action={removeMember}><input type="hidden" name="org_id" value={ws.id} /><input type="hidden" name="user_id" value={m.user_id} /><button className={buttonClass("danger", "sm")}>{t("leave")}</button></form>
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="matrix" className="mt-12">
        <h2 id="matrix" className="text-xl font-extrabold">{t("permissionsTitle")}</h2>
        <div className="mt-4 overflow-x-auto rounded-[var(--radius-field)] ring-1 ring-line">
          <table className="w-full min-w-[760px] border-collapse bg-sheet text-sm">
            <thead>
              <tr className="bg-paper">
                <th scope="col" className="sticky start-0 bg-paper p-3 text-start font-semibold"></th>
                {roleList.map((r) => <th key={r.id} scope="col" className="p-3 text-center font-semibold">{label(r)}</th>)}
              </tr>
            </thead>
            <tbody>
              {(perms ?? []).map((p) => (
                <tr key={p.key} className="border-t border-line">
                  <th scope="row" className="sticky start-0 bg-sheet p-3 text-start font-medium">{tp(p.key.replace(".", "_"))}</th>
                  {roleList.map((r) => {
                    const has = r.key === "owner" || r.permissions.includes("*") || r.permissions.includes(p.key);
                    return <td key={r.id} className="p-3 text-center">{has ? <span className="text-tunnel" aria-label="✓">●</span> : <span className="text-line" aria-label="—">○</span>}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
