import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SocialForm } from "@/components/social-center/forms";
import { PostEditor } from "@/components/social-center/editor";
import { savePost } from "@/lib/actions/social-center";
import { hasSocialCenter } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function NewPost({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ c?: string; d?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("social.publish") || !(await hasSocialCenter())) notFound();
  const sp = await searchParams;
  const t = await getTranslations("sc");
  const supabase = await createClient();
  const { data: cl } = await supabase.from("contacts").select("id, name").eq("org_id", ws.id).eq("kind", "client").order("name").limit(200);
  const clients = (cl ?? []) as { id: string; name: string }[];
  return (
    <div className="mx-auto min-w-0 max-w-6xl">
      <Link href={`/app/${ws.slug}/social`} className="text-sm font-semibold text-tunnel underline">{t("title")}</Link>
      <h1 className="display mt-2 text-4xl text-tunnel">{t("newPost")}</h1>
      <SocialForm action={savePost} submit={t("create")} className="mt-6 grid gap-6" testId="post-form">
        <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="slug" value={ws.slug} /><input type="hidden" name="locale" value={locale} />
        <PostEditor org={ws.id} clients={clients} init={{ title: "", body: "", variants: {}, networks: ["instagram"], format: "post", media: [], when: /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? "") ? `${sp.d}T10:00` : "", client: clients.some((c) => c.id === sp.c) ? sp.c! : "", campaign: "" }} />
      </SocialForm>
    </div>
  );
}
