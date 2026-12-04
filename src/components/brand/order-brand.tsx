import { getTranslations } from "next-intl/server";
import { BrandForm } from "@/components/brand/brand-form";
import { FileName } from "@/components/files/file-name";
import { shareBrandFiles } from "@/lib/actions/brand-center";
import { createClient } from "@/lib/supabase/server";

type F = { id: string; name: string; mime: string; entity_id: string };

/**
 * Brand files on an order. The buyer picks which brand files the business may use (no need to send them again);
 * the business sees only the files that were shared.
 */
export async function OrderBrandFiles({ orderId, buyerOrgId, side, open }: { orderId: string; buyerOrgId: string; side: "buyer" | "vendor"; open: boolean }) {
  const supabase = await createClient();
  const t = await getTranslations("brandCenter");
  const { data: shares, error } = await supabase.from("brand_file_shares").select("file_id").eq("order_id", orderId);
  if (error) return null;
  const sharedIds = new Set((shares ?? []).map((s) => s.file_id as string));
  let files: F[] = [];
  let brands = new Map<string, string>();
  if (side === "buyer") {
    const { data: bs } = await supabase.from("client_brands").select("id,name").eq("org_id", buyerOrgId);
    brands = new Map((bs ?? []).map((b) => [b.id as string, b.name as string]));
    if (brands.size) {
      const { data } = await supabase.from("file_assets").select("id,name,mime,entity_id").eq("entity_type", "brand").in("entity_id", [...brands.keys()]).is("deleted_at", null).order("created_at");
      files = (data ?? []) as F[];
    }
  } else if (sharedIds.size) {
    const { data } = await supabase.from("file_assets").select("id,name,mime,entity_id").in("id", [...sharedIds]);
    files = (data ?? []) as F[];
  }
  const shared = files.filter((f) => sharedIds.has(f.id));
  const notShared = files.filter((f) => !sharedIds.has(f.id));
  if (side === "vendor" && shared.length === 0) return null;
  if (side === "buyer" && files.length === 0) return (
    <section aria-labelledby="brandfiles" className="rounded-[24px] bg-paper p-5 ring-1 ring-line" data-testid="order-brand">
      <h2 id="brandfiles" className="text-lg font-extrabold">{t("orderTitle")}</h2>
      <p className="mt-1 text-sm text-ink-soft">{t("orderNoFiles")}</p>
    </section>
  );
  const row = (f: F) => (
    <a href={`/api/files/${f.id}`} target="_blank" rel="noopener" className="min-w-0 truncate font-semibold hover:underline"><FileName name={f.name} /></a>
  );
  return (
    <section aria-labelledby="brandfiles" className="rounded-[24px] bg-paper p-5 ring-1 ring-line" data-testid="order-brand">
      <h2 id="brandfiles" className="text-lg font-extrabold">{t("orderTitle")}</h2>
      <p className="mt-1 text-sm text-ink-soft">{side === "buyer" ? t("orderHintBuyer") : t("orderHintVendor")}</p>
      {shared.length > 0 && (
        <ul className="mt-3 grid gap-2" data-testid="shared-brand-files">
          {shared.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-tunnel-tint px-3 py-2">
              {row(f)}
              {side === "buyer" && open && (
                <BrandForm action={shareBrandFiles} submit={t("unshare")} variant="quiet" className="flex items-center gap-2">
                  <input type="hidden" name="order" value={orderId} /><input type="hidden" name="file" value={f.id} /><input type="hidden" name="share" value="false" />
                </BrandForm>
              )}
            </li>
          ))}
        </ul>
      )}
      {side === "buyer" && open && notShared.length > 0 && (
        <div className="mt-4"><BrandForm action={shareBrandFiles} submit={t("share")} testId="share-brand">
          <input type="hidden" name="order" value={orderId} />
          <fieldset className="grid gap-1.5"><legend className="mb-1 text-sm font-semibold">{t("pickFiles")}</legend>
            {notShared.map((f) => (
              <label key={f.id} className="flex items-center gap-2 text-[0.95rem]">
                <input type="checkbox" name="file" value={f.id} className="size-4" />
                <span className="min-w-0 truncate"><FileName name={f.name} /></span>
                <span className="shrink-0 text-xs text-ink-soft">{brands.get(f.entity_id)}</span>
              </label>
            ))}
          </fieldset>
        </BrandForm></div>
      )}
    </section>
  );
}
