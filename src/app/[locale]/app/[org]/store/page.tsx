import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Notice } from "@/components/ui/notice";
import { TextArea, TextField } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { GalleryEditor, ImagePicker, PackageItems, ProductOrder, SectionsEditor, StoreForm } from "@/components/store/manager";
import { addCollection, deleteCollection, deletePackage, savePackage, savePage, saveVideos, setCollectionItems, setProductOrder } from "@/lib/actions/store";
import { hasStoreComplete, hasStoreFont, hasStoreManager } from "@/lib/data/features";
import { STORE_FONTS } from "@/lib/fonts";
import { shekel } from "@/lib/domain/pricing";
import { israelToday } from "@/lib/domain/dates";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const TABS = ["page", "media", "products", "packages", "performance", "quality"] as const;
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const SECTIONS = ["featured", "collections", "products", "packages", "gallery", "videos", "portfolio", "reviews", "about"];
const card = "rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line";
type Page = { font?: string | null; availability?: "open" | "busy" | "away"; away_until?: string | null; policies?: Record<string, string>; tagline: string | null; about: string | null; service_areas: string[] | null; website: string | null; logo_path: string | null; cover_path: string | null;
  gallery: string[]; videos: { url: string; title: string }[]; phone: string | null; whatsapp: string | null; city: string | null; address: string | null;
  hours: Record<string, string>; featured: string[]; sections: string[]; accent: string | null };
type Pkg = { id: string; title: string; description: string | null; price: number; items: { offering_id: string; qty: number }[]; active: boolean; starts_at: string | null; ends_at: string | null };

export default async function StoreManager({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ tab?: string; edit?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(can("vendor.manage") || can("catalog.manage")) || !(await hasStoreManager())) notFound();
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "page";
  const [t, format] = await Promise.all([getTranslations("store"), getFormatter()]);
  const supabase = await createClient();
  const [{ data: pageRow }, { data: offerings }, { data: quality }] = await Promise.all([
    supabase.from("vendor_pages").select("*").eq("org_id", ws.id).maybeSingle(),
    supabase.from("offerings").select("id, title, status, cover_path, price_from, sort, category_id").eq("org_id", ws.id).neq("status", "archived").order("sort").order("created_at"),
    supabase.rpc("store_quality", { p_org: ws.id }),
  ]);
  const complete = await hasStoreComplete();
  const fonts = await hasStoreFont();
  const page = (pageRow ?? { gallery: [], videos: [], hours: {}, featured: [], sections: SECTIONS }) as Page;
  const products = (offerings ?? []) as { id: string; title: string; status: string; cover_path: string | null; price_from: number | null; category_id: string }[];
  const q = quality as { score: number; missing: string[]; rating: number | null; reviews: number } | null;
  const base = `/app/${ws.slug}/store`;
  const editPage = can("vendor.manage");
  const editCatalog = can("catalog.manage");
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;

  let body: React.ReactNode = null;
  if (tab === "page") {
    body = (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section className={card}>
          {editPage ? (
            <StoreForm action={savePage} submit={t("save")} testId="page-form">
              <input type="hidden" name="org" value={ws.id} />
              <TextField name="tagline" label={t("tagline")} defaultValue={page.tagline ?? ""} maxLength={140} />
              <TextArea name="about" label={t("about")} hint={t("aboutHint")} defaultValue={page.about ?? ""} maxLength={3000} rows={6} />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField name="phone" type="tel" label={t("phone")} defaultValue={page.phone ?? ""} dir="ltr" />
                <TextField name="whatsapp" type="tel" label={t("whatsapp")} defaultValue={page.whatsapp ?? ""} dir="ltr" placeholder="9725…" />
                <TextField name="city" label={t("city")} defaultValue={page.city ?? ""} maxLength={60} />
                <TextField name="address" label={t("address")} defaultValue={page.address ?? ""} maxLength={160} />
                <TextField name="website" type="url" label={t("website")} defaultValue={page.website ?? ""} dir="ltr" placeholder="https://" />
                <TextField name="areas" label={t("areasField")} defaultValue={(page.service_areas ?? []).join(", ")} />
              </div>
              <fieldset className="grid gap-2">
                <legend className="font-semibold">{t("hours")}</legend>
                <p className="text-sm text-ink-soft">{t("hoursHint")}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {DAYS.map((d) => (
                    <label key={d} className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-2 text-sm">{t(`d_${d}`)}
                      <input name={`h_${d}`} defaultValue={page.hours?.[d] ?? ""} dir="ltr" pattern="\d{2}:\d{2}-\d{2}:\d{2}" placeholder="09:00-18:00"
                        className="h-10 rounded-[var(--radius-field)] border border-line bg-paper px-3" /></label>
                  ))}
                </div>
              </fieldset>
              {complete && (
                <fieldset className="grid gap-3 rounded-[16px] bg-cream p-4" data-testid="availability">
                  <legend className="sr-only">{t("availability")}</legend>
                  <p className="font-semibold">{t("availability")}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select name="availability" defaultValue={page.availability ?? "open"} aria-label={t("availability")} className="h-11 rounded-[var(--radius-field)] border border-line bg-paper px-3">
                      {(["open", "busy", "away"] as const).map((k) => <option key={k} value={k}>{t(`av_${k}`)}</option>)}
                    </select>
                    <TextField name="away_until" type="date" label={t("awayUntil")} defaultValue={page.away_until ?? ""} />
                  </div>
                </fieldset>
              )}
              {complete && (
                <fieldset className="grid gap-3" data-testid="policies">
                  <legend className="font-semibold">{t("policies")}</legend>
                  <p className="text-sm text-ink-soft">{t("policiesHint")}</p>
                  {(["cancellation", "changes", "delivery", "files", "returns"] as const).map((k) => (
                    <TextArea key={k} name={`pol_${k}`} label={t(`pol_${k}`)} defaultValue={page.policies?.[k] ?? ""} maxLength={1200} rows={2} />
                  ))}
                </fieldset>
              )}
              {fonts && (
                <fieldset className="grid gap-2" data-testid="font-picker">
                  <legend className="font-semibold">{t("fontTitle")}</legend>
                  <p className="text-sm text-ink-soft">{t("fontHint")}</p>
                  <label className="flex items-center gap-2 rounded-[12px] p-2 ring-1 ring-line has-[:checked]:ring-2 has-[:checked]:ring-tunnel">
                    <input type="radio" name="font" value="" defaultChecked={!page.font} className="size-4" />{t("fontDefault")}</label>
                  {(["he", "ar", "latin"] as const).map((sc) => (
                    <div key={sc} className="grid gap-2">
                      <p className="text-xs font-semibold text-ink-soft">{t(sc === "he" ? "fontHe" : sc === "ar" ? "fontAr" : "fontLatin")}</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {STORE_FONTS.filter((f) => f.script === sc).map((f) => (
                          <label key={f.slug} className="grid cursor-pointer gap-0.5 rounded-[12px] p-2 ring-1 ring-line has-[:checked]:bg-tunnel-tint has-[:checked]:ring-2 has-[:checked]:ring-tunnel">
                            <link rel="stylesheet" href={`/fonts/${f.slug}/font.css`} precedence="default" />
                            <input type="radio" name="font" value={f.slug} defaultChecked={page.font === f.slug} className="sr-only" />
                            <span className="text-lg leading-tight" style={{ fontFamily: `"${f.family}"` }} dir={sc === "latin" ? "ltr" : "rtl"}>{sc === "he" ? "חנות יפה" : sc === "ar" ? "متجر جميل" : "Beautiful store"}</span>
                            <span className="text-xs text-ink-soft" dir="ltr">{f.family.replace(" Variable", "")}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </fieldset>
              )}
              <label className="flex items-center gap-3 font-semibold">{t("accent")}
                <input type="color" name="accent" defaultValue={page.accent ?? "#2f3ab5"} className="h-10 w-16 rounded-lg border border-line" /></label>
              <SectionsEditor initial={page.sections ?? SECTIONS} all={SECTIONS} />
            </StoreForm>
          ) : <Notice tone="warn">{t("e_forbidden")}</Notice>}
        </section>
        <section className={`${card} grid content-start gap-6`}>
          {editPage && <ImagePicker org={ws.id} field="logo_path" current={page.logo_path} label={t("logo")} shape="square" />}
          {editPage && <ImagePicker org={ws.id} field="cover_path" current={page.cover_path} label={t("cover")} />}
        </section>
      </div>
    );
  } else if (tab === "media") {
    body = (
      <div className="grid gap-6">
        <section className={card}>
          <h2 className="text-xl font-extrabold">{t("gallery")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("galleryHint")}</p>
          <div className="mt-4">{editPage ? <GalleryEditor org={ws.id} initial={page.gallery ?? []} /> : null}</div>
        </section>
        <section className={card}>
          <h2 className="text-xl font-extrabold">{t("videos")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("videosHint")}</p>
          {(page.videos ?? []).length === 0 ? <p className="mt-3 text-ink-soft">{t("noVideos")}</p> : (
            <ul className="mt-3 divide-y divide-line" data-testid="videos">
              {page.videos.map((v, i) => (
                <li key={v.url + i} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="font-semibold">{v.title || "—"}</span><a href={v.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="truncate text-tunnel underline">{v.url}</a>
                  {editPage && <StoreForm action={saveVideos} submit={t("remove")} variant="ghost" size="sm" className="ms-auto flex items-center gap-2">
                    <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="videos" value={JSON.stringify(page.videos)} /><input type="hidden" name="remove" value={i} />
                  </StoreForm>}
                </li>
              ))}
            </ul>
          )}
          {editPage && (page.videos ?? []).length < 8 && (
            <StoreForm action={saveVideos} submit={t("addVideo")} className="mt-4 grid gap-3 sm:grid-cols-2" testId="video-form">
              <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="videos" value={JSON.stringify(page.videos ?? [])} />
              <TextField name="url" type="url" label={t("videoUrl")} dir="ltr" required placeholder="https://www.youtube.com/watch?v=…" />
              <TextField name="title" label={t("videoTitle")} maxLength={80} />
            </StoreForm>
          )}
        </section>
      </div>
    );
  } else if (tab === "products") {
    const { data: cols } = await supabase.from("store_collections").select("id, name, store_collection_items(offering_id)").eq("org_id", ws.id).order("sort");
    const collections = (cols ?? []) as { id: string; name: string; store_collection_items: { offering_id: string }[] }[];
    body = products.length === 0 ? (
      <div className={`${card} grid justify-items-start gap-3`}><p>{t("noProducts")}</p><Link href={`/app/${ws.slug}/catalog`} className={buttonClass("primary")}>{t("toCatalog")}</Link></div>
    ) : (
      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-xl font-extrabold">{t("products")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("featuredHint")}</p>
          {editCatalog && editPage ? (
            <StoreForm action={setProductOrder} submit={t("save")} className="mt-4 grid gap-4">
              <input type="hidden" name="org" value={ws.id} />
              <ProductOrder products={products.map((p) => ({ id: p.id, title: p.title, cover: p.cover_path, status: p.status }))} featured={page.featured ?? []} />
            </StoreForm>
          ) : <ul className="mt-3 grid gap-1">{products.map((p) => <li key={p.id}>{p.title}</li>)}</ul>}
        </section>
        <section className={card}>
          <h2 className="text-xl font-extrabold">{t("collections")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("collectionsHint")}</p>
          <ul className="mt-4 grid gap-4" data-testid="collections">
            {collections.map((c) => (
              <li key={c.id} className="rounded-[14px] bg-paper p-4 ring-1 ring-line">
                <StoreForm action={setCollectionItems} submit={t("save")} size="sm" className="grid gap-2">
                  <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="id" value={c.id} />
                  <p className="font-bold">{c.name}</p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {products.map((p) => (
                      <label key={p.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="items" value={p.id} defaultChecked={c.store_collection_items.some((i) => i.offering_id === p.id)} className="size-4 accent-[var(--color-tunnel)]" />{p.title}
                      </label>
                    ))}
                  </div>
                </StoreForm>
                <StoreForm action={deleteCollection} submit={t("deleteCollection")} variant="ghost" size="sm" className="mt-2 flex">
                  <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="id" value={c.id} />
                </StoreForm>
              </li>
            ))}
          </ul>
          {editCatalog && (
            <StoreForm action={addCollection} submit={t("addCollection")} variant="quiet" className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <input type="hidden" name="org" value={ws.id} />
              <TextField name="name" label={t("newCollection")} required minLength={2} maxLength={60} />
            </StoreForm>
          )}
        </section>
      </div>
    );
  } else if (tab === "packages") {
    const { data } = await supabase.from("store_packages").select("id, title, description, price, items, active, starts_at, ends_at").eq("org_id", ws.id).order("sort").order("created_at");
    const pkgs = (data ?? []) as Pkg[];
    const editing = pkgs.find((p) => p.id === sp.edit);
    const values = new Map<string, number>();
    await Promise.all(pkgs.map(async (p) => { const { data: v } = await supabase.rpc("package_value", { p_package: p.id }); values.set(p.id, Number(v ?? 0)); }));
    const title = new Map(products.map((p) => [p.id, p.title]));
    body = (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className={card}>
          <h2 className="text-xl font-extrabold">{t("packages")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("packagesHint")}</p>
          {pkgs.length === 0 ? <p className="mt-4 text-ink-soft">{t("noPackages")}</p> : (
            <ul className="mt-4 grid gap-3" data-testid="packages">
              {pkgs.map((p) => {
                const worth = values.get(p.id) ?? 0;
                const pct = worth > p.price ? Math.round((1 - p.price / worth) * 100) : 0;
                return (
                  <li key={p.id} className="rounded-[14px] bg-paper p-4 ring-1 ring-line">
                    <div className="flex flex-wrap items-center gap-2">
                      <b>{p.title}</b><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.active ? "bg-ok/12 text-ok" : "bg-ink/6 text-ink-soft"}`}>{p.active ? t("active") : t("inactive")}</span>
                      <span className="ms-auto font-extrabold">{money(p.price)}</span>
                    </div>
                    <ul className="mt-2 text-sm text-ink-soft">{p.items.map((i) => <li key={i.offering_id}>• {title.get(i.offering_id) ?? "—"} × {i.qty}</li>)}</ul>
                    {pct > 0 && <p className="mt-1 text-sm font-semibold text-wine">{t("save_pct", { pct })} · {t("worth")}: {money(worth)}</p>}
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <Link href={`${base}?tab=packages&edit=${p.id}`} className="text-sm font-semibold text-tunnel underline">{t("edit")}</Link>
                      <StoreForm action={deletePackage} submit={t("deletePackage")} variant="ghost" size="sm" className="flex"><input type="hidden" name="org" value={ws.id} /><input type="hidden" name="id" value={p.id} /></StoreForm>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        {editCatalog && products.length >= 2 && (
          <section className={card}>
            <h2 className="text-xl font-extrabold">{editing ? editing.title : t("addPackage")}</h2>
            <StoreForm key={editing?.id ?? "new"} action={savePackage} submit={editing ? t("savePackage") : t("addPackage")} className="mt-4 grid gap-3" testId="package-form">
              <input type="hidden" name="org" value={ws.id} />
              {editing && <input type="hidden" name="id" value={editing.id} />}
              <TextField name="title" label={t("pkgTitle")} defaultValue={editing?.title ?? ""} required minLength={2} maxLength={80} />
              <TextArea name="description" label={t("pkgDesc")} defaultValue={editing?.description ?? ""} maxLength={600} rows={3} />
              <TextField name="price" type="number" step="0.01" min="0.01" label={t("pkgPrice")} defaultValue={editing ? String(editing.price / 100) : ""} required />
              <PackageItems products={products.filter((p) => p.status === "published").map((p) => ({ id: p.id, title: p.title }))} initial={editing?.items ?? []} />
              <fieldset className="grid gap-2 sm:grid-cols-2">
                <legend className="font-semibold">{t("pkgDates")}</legend>
                <TextField name="starts_at" type="date" label={t("dateFrom")} defaultValue={editing?.starts_at ?? ""} min={editing ? undefined : israelToday()} />
                <TextField name="ends_at" type="date" label={t("until")} defaultValue={editing?.ends_at ?? ""} />
              </fieldset>
              <label className="flex items-center gap-2 font-semibold">
                <input type="hidden" name="active" value="off" />
                <input type="checkbox" name="active" value="on" defaultChecked={editing ? editing.active : true} className="size-5 accent-[var(--color-tunnel)]" />{t("active")}</label>
            </StoreForm>
          </section>
        )}
      </div>
    );
  } else if (tab === "performance") {
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const { data: cust } = complete ? await supabase.rpc("store_customer_stats", { p_org: ws.id, p_days: 30 }) : { data: null };
    const cs = cust as { new: number; returning: number; customers: number; repeat_all_time: number } | null;
    // M58: products waiting in customers' carts for over a day (counts only; absent before the migration)
    const { data: openCarts, error: cartsErr } = await supabase.rpc("store_open_carts", { p_org: ws.id });
    const { data: dueRows, error: dueErr } = await supabase.rpc("store_reorder_due", { p_org: ws.id });
    const due = dueErr ? null : ((dueRows ?? []) as { offering_id: string; product: string; customer: string; last_order_at: string; due_at: string }[]);
    const carts = cartsErr ? null : ((openCarts ?? []) as { offering_id: string; title: string; carts: number; oldest: string }[]);
    const [{ data: views }, { data: orders }, { count: favs }, { count: rfqs }] = await Promise.all([
      supabase.from("store_views").select("offering_id, day, views").eq("org_id", ws.id).gte("day", since),
      supabase.from("orders").select("id, subtotal, status, order_items(offering_id, title, price)").eq("vendor_org_id", ws.id).gte("created_at", since),
      supabase.rpc("store_favorites_count", { p_org: ws.id }).then((r) => ({ count: Number(r.data ?? 0) })),
      supabase.from("quote_requests").select("id", { count: "exact", head: true }).eq("target_vendor_id", ws.id).gte("created_at", since),
    ]);
    const v = (views ?? []) as { offering_id: string | null; day: string; views: number }[];
    const storeViews = v.filter((x) => !x.offering_id).reduce((a, x) => a + x.views, 0);
    const productViews = v.filter((x) => x.offering_id).reduce((a, x) => a + x.views, 0);
    const live = ((orders ?? []) as { id: string; subtotal: number; status: string; order_items: { offering_id: string | null; title: string; price: number }[] }[]).filter((o) => !["declined", "cancelled"].includes(o.status));
    const revenue = live.reduce((a, o) => a + o.subtotal, 0);
    const totalViews = storeViews + productViews;
    const conv = totalViews ? Math.round((live.length / totalViews) * 1000) / 10 : 0;
    const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10));
    const perDay = days.map((d) => v.filter((x) => x.day === d).reduce((a, x) => a + x.views, 0));
    const max = Math.max(1, ...perDay);
    const top = products.map((p) => ({ p, views: v.filter((x) => x.offering_id === p.id).reduce((a, x) => a + x.views, 0),
      orders: live.filter((o) => o.order_items.some((i) => i.offering_id === p.id)).length })).sort((a, b) => b.orders - a.orders || b.views - a.views).slice(0, 6);
    // Y6.9: what came through TUNNEL — the last six months of orders from the marketplace, quotes and Outdoor
    const since6 = new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1).toISOString();
    const { data: tOrders } = await supabase.from("orders").select("created_at, subtotal, discount, commission, buyer_org_id, source, status")
      .eq("vendor_org_id", ws.id).gte("created_at", since6).order("created_at");
    const { data: firstOrders } = await supabase.from("orders").select("buyer_org_id, created_at").eq("vendor_org_id", ws.id).order("created_at").limit(2000);
    const firstAt = new Map<string, string>();
    for (const o of firstOrders ?? []) if (!firstAt.has(o.buyer_org_id)) firstAt.set(o.buyer_org_id, o.created_at);
    const monthKey = (d: string) => d.slice(0, 7);
    const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(new Date().getFullYear(), new Date().getMonth() - 5 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
    const tLive = ((tOrders ?? []) as { created_at: string; subtotal: number; discount: number | null; commission: number; buyer_org_id: string; source: string; status: string }[])
      .filter((o) => !["declined", "cancelled", "pending_vendor"].includes(o.status));
    const byMonth = months.map((m) => {
      const os = tLive.filter((o) => monthKey(o.created_at) === m);
      return { m, orders: os.length, revenue: os.reduce((a, o) => a + o.subtotal - (o.discount ?? 0), 0), commission: os.reduce((a, o) => a + o.commission, 0),
        newCustomers: new Set(os.filter((o) => firstAt.get(o.buyer_org_id) && monthKey(firstAt.get(o.buyer_org_id)!) === m).map((o) => o.buyer_org_id)).size };
    });
    const bySource = ["marketplace", "quote", "outdoor"].map((src) => ({ src, n: tLive.filter((o) => o.source === src).length, revenue: tLive.filter((o) => o.source === src).reduce((a, o) => a + o.subtotal - (o.discount ?? 0), 0) }));
    // Y6.7: where the store shows in the marketplace — each published product's place in its category list
    const pubs = products.filter((p) => p.status === "published");
    const catIds = [...new Set(pubs.map((p) => p.category_id))];
    const ranks = new Map<string, { pos: number; of: number }>();
    await Promise.all(catIds.map(async (c) => {
      const { data: list } = await supabase.rpc("public_listings", { p_category: c, p_vendor: null, p_limit: 200 });
      const ids = ((list ?? []) as { id: string }[]).map((x) => x.id);
      for (const p of pubs.filter((x) => x.category_id === c)) { const i = ids.indexOf(p.id); if (i >= 0) ranks.set(p.id, { pos: i + 1, of: ids.length }); }
    }));
    const { data: catRows } = catIds.length ? await supabase.from("categories").select("id, slug, name_he, name_ar, name_en").in("id", catIds) : { data: [] };
    const catName = new Map(((catRows ?? []) as { id: string; slug: string; name_he: string; name_ar: string; name_en: string }[]).map((c) => [c.id, { slug: c.slug, name: c[`name_${locale}` as "name_he"] || c.name_he }]));
    const tiles: [string, React.ReactNode][] = [["views", totalViews], ["ordersN", live.length], ["conversion", `${conv}%`], ["revenue", money(revenue)],
      ["avgOrder", live.length ? money(Math.round(revenue / live.length)) : "—"], ["favorites", favs ?? 0], ["requests", rfqs ?? 0], ["rating", q?.rating ? `${q.rating} ★ (${q.reviews})` : "—"]];
    body = (
      <div className="grid gap-6 [&>*]:min-w-0">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0" data-testid="perf">
          {tiles.map(([k, val]) => <div key={k} className={card}><dt className="text-sm text-ink-soft">{t(k)}</dt><dd className="mt-1 text-2xl font-extrabold">{val}</dd></div>)}
        </dl>
        {cs && (
          <section className={card} data-testid="customers">
            <h2 className="text-lg font-bold">{t("custTitle")}</h2>
            <dl className="mt-3 grid grid-cols-3 gap-3">
              <div><dt className="text-sm text-ink-soft">{t("newCustomers")}</dt><dd className="text-2xl font-extrabold">{cs.new}</dd></div>
              <div><dt className="text-sm text-ink-soft">{t("returningCustomers")}</dt><dd className="text-2xl font-extrabold">{cs.returning}</dd></div>
              <div><dt className="text-sm text-ink-soft">{t("repeatAll")}</dt><dd className="text-2xl font-extrabold">{cs.repeat_all_time}</dd></div>
            </dl>
            {cs.customers > 0 && <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-mist" aria-hidden><span className="bg-tunnel" style={{ width: `${(cs.new / cs.customers) * 100}%` }} /><span className="bg-sky" style={{ width: `${(cs.returning / cs.customers) * 100}%` }} /></div>}
            <p className="mt-3 text-xs text-ink-soft">{t("custNote")}</p>
          </section>
        )}
        <section className={card}>
          <h2 className="text-lg font-bold">{t("viewsChart")}</h2>
          {totalViews === 0 ? <p className="mt-3 text-ink-soft">{t("noData")}</p> : (
            <div className="mt-4 flex h-36 items-end gap-1" role="img" aria-label={`${t("viewsChart")}: ${totalViews}`}>
              {perDay.map((n, i) => <span key={days[i]} title={`${format.dateTime(new Date(days[i]), { day: "numeric", month: "short" })}: ${n}`} className="flex-1 rounded-t-[3px] bg-tunnel" style={{ height: `${Math.max(2, (n / max) * 100)}%` }} />)}
            </div>
          )}
          <p className="mt-3 text-xs text-ink-soft">{t("viewsNote")}</p>
        </section>
        <section className={card} data-testid="visibility">
          <h2 className="text-lg font-bold">{t("visTitle")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{pubs.length ? t("visLead", { n: pubs.length, cats: catIds.length }) : t("visNone")}</p>
          {pubs.length > 0 && (
            <ol className="mt-3 divide-y divide-line">
              {pubs.map((p) => { const r = ranks.get(p.id); const c = catName.get(p.category_id); return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm" data-vis={p.title}>
                  <span className="min-w-0 flex-1 font-semibold">{p.title}</span>
                  {c && <Link href={`/c/${c.slug}`} className="text-tunnel underline-offset-4 hover:underline">{c.name}</Link>}
                  <span className="font-bold" data-rank={r ? `${r.pos}/${r.of}` : "-"}>{r ? t("visRank", { pos: r.pos, of: r.of }) : t("visHidden")}</span>
                </li>); })}
            </ol>
          )}
          <p className="mt-3 text-xs text-ink-soft">{t("visNote")}</p>
        </section>
        <section className={card} data-testid="tunnel-revenue">
          <h2 className="text-lg font-bold">{t("tRevTitle")}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead><tr className="text-start text-ink-soft"><th className="py-1 text-start font-semibold">{t("tRevMonth")}</th><th className="text-start font-semibold">{t("ordersN")}</th><th className="text-start font-semibold">{t("revenue")}</th><th className="text-start font-semibold">{t("tRevNew")}</th><th className="text-start font-semibold">{t("tRevCommission")}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {byMonth.map((r) => <tr key={r.m} data-month={r.m}><td className="py-2 font-semibold">{format.dateTime(new Date(r.m + "-15"), { month: "short", year: "numeric" })}</td><td data-orders={r.orders}>{r.orders}</td><td>{money(r.revenue)}</td><td>{r.newCustomers}</td><td>{money(r.commission)}</td></tr>)}
              </tbody>
              <tfoot><tr className="font-extrabold"><td className="py-2">{t("tRevTotal")}</td><td data-total-orders={tLive.length}>{tLive.length}</td><td>{money(byMonth.reduce((a, r) => a + r.revenue, 0))}</td><td>{byMonth.reduce((a, r) => a + r.newCustomers, 0)}</td><td>{money(byMonth.reduce((a, r) => a + r.commission, 0))}</td></tr></tfoot>
            </table>
          </div>
          <p className="mt-3 flex flex-wrap gap-3 text-sm">{bySource.map((x) => <span key={x.src} className="rounded-full px-3 py-1 ring-1 ring-line" data-src={x.src}>{t(`src_${x.src}`)}: {x.n} · {money(x.revenue)}</span>)}</p>
          <p className="mt-3 text-xs text-ink-soft">{t("tRevNote")}</p>
        </section>
        {due && (
          <section className={card} data-testid="reorder-due">
            <h2 className="text-lg font-bold">{t("reorderDue")}</h2>
            {due.length === 0 ? <p className="mt-3 text-ink-soft">{t("reorderNone")}</p> : (
              <ol className="mt-3 divide-y divide-line">
                {due.map((d, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm" data-due={d.customer}>
                    <span className="min-w-0 flex-1"><span className="font-semibold">{d.customer}</span> · {d.product}</span>
                    <span className="text-ink-soft">{t("reorderLast", { date: format.dateTime(new Date(d.last_order_at), { day: "numeric", month: "short", year: "numeric" }) })}</span>
                    <span className={`font-bold ${new Date(d.due_at) <= new Date() ? "text-wine" : ""}`}>{t("reorderDueOn", { date: format.dateTime(new Date(d.due_at), { day: "numeric", month: "short" }) })}</span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-3 text-xs text-ink-soft">{t("reorderNote")}</p>
          </section>
        )}
        {carts && (
          <section className={card} data-testid="open-carts">
            <h2 className="text-lg font-bold">{t("openCarts")}</h2>
            {carts.length === 0 ? <p className="mt-3 text-ink-soft">{t("openCartsNone")}</p> : (
              <ol className="mt-3 divide-y divide-line">
                {carts.map((c) => <li key={c.offering_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm" data-cart-offering={c.title}><span className="min-w-0 flex-1 font-semibold">{c.title}</span><span className="font-bold" data-carts={c.carts}>{t("openCartsN", { n: c.carts })}</span><span className="text-ink-soft">{t("openCartsSince", { date: format.dateTime(new Date(c.oldest), { day: "numeric", month: "short" }) })}</span></li>)}
              </ol>
            )}
            <p className="mt-3 text-xs text-ink-soft">{t("openCartsNote")}</p>
          </section>
        )}
        <section className={card}>
          <h2 className="text-lg font-bold">{t("topProducts")}</h2>
          <ol className="mt-3 divide-y divide-line">
            {top.map(({ p, views: n, orders: o }) => <li key={p.id} className="flex items-center gap-3 py-2 text-sm"><span className="flex-1 font-semibold">{p.title}</span><span className="text-ink-soft">{t("views")} {n}</span><span className="font-bold">{t("ordersN")} {o}</span></li>)}
          </ol>
        </section>
      </div>
    );
  } else {
    const missing = q?.missing ?? [];
    body = (
      <section className={card} data-testid="quality">
        <h2 className="text-xl font-extrabold">{t("qualityTitle")}</h2>
        <p className="mt-1 text-ink-soft">{t("qualitySub")}</p>
        <div className="mt-4 flex items-center gap-4">
          <span className="text-5xl font-extrabold text-tunnel" data-score={q?.score ?? 0}>{q?.score ?? 0}</span>
          <span className="h-3 flex-1 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-tunnel" style={{ width: `${q?.score ?? 0}%` }} /></span>
        </div>
        {missing.length === 0 ? <p className="mt-4 font-semibold text-ok">{t("qualityDone")}</p> : (
          <ul className="mt-4 grid gap-2">{missing.map((m) => <li key={m} className="flex items-center gap-2"><span aria-hidden className="size-2 rounded-full bg-warn" />{t(`q_${m}`)}</li>)}</ul>
        )}
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl text-tunnel">{t("title")}</h1>
          <p className="mt-2 max-w-[60ch] text-ink-soft">{t("sub")}</p>
        </div>
        <Link href={`/v/${ws.slug}`} className={buttonClass("quiet")}>{t("preview")}</Link>
      </div>
      {ws.vendor_status !== "approved" && <div className="mt-4"><Notice tone="warn">{t("notPublic")}</Notice></div>}
      {q && tab !== "quality" && <p className="mt-4 text-sm"><Link href={`${base}?tab=quality`} className="font-semibold text-tunnel underline">{t("qualityTitle")}: {q.score}/100</Link></p>}
      <nav aria-label={t("title")} className="mt-5 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((k) => <Link key={k} href={`${base}?tab=${k}`} aria-current={tab === k ? "page" : undefined}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 ${tab === k ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{t(`tab_${k}`)}</Link>)}
      </nav>
      <div className="mt-6">{body}</div>
    </div>
  );
}
