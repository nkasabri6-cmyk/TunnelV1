import { z } from "zod";

/** Israeli ID / company number check digit (same algorithm as the database's is_valid_il_id). */
export function isValidIsraeliId(raw: string): boolean {
  const v = raw.trim();
  if (!/^\d{5,9}$/.test(v)) return false;
  const padded = v.padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(padded[i]) * ((i % 2) + 1);
    if (d > 9) d -= 9;
    sum += d;
  }
  return sum % 10 === 0;
}

/** URL-safe workspace handle. Non-Latin names produce an empty string, so the user types one. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .replace(/[_\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;

export const BUSINESS_TYPES = [
  "customer", "ad_agency", "print_house", "graphic_designer", "social_manager", "photographer",
  "production_company", "influencer", "signage", "events", "digital_marketing", "web_studio",
  "promo_products", "copywriting", "outdoor_media", "content_creator", "other",
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const workspaceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().regex(SLUG_RE),
  businessTypes: z.array(z.enum(BUSINESS_TYPES)).min(1).max(8),
});

export const LEGAL_ENTITIES = ["exempt_dealer", "licensed_dealer", "company", "nonprofit", "other"] as const;

export const vendorApplicationSchema = z.object({
  legal_entity: z.enum(LEGAL_ENTITIES),
  legal_name: z.string().trim().min(2).max(160),
  tax_id: z.string().trim().refine(isValidIsraeliId, "tax_id"),
  owner_name: z.string().trim().min(2).max(120),
  contact_email: z.email(),
  contact_phone: z.string().trim().regex(/^[0-9+\- ]{9,16}$/),
  business_types: z.array(z.enum(BUSINESS_TYPES)).min(1),
  category_ids: z.array(z.uuid()).min(1).max(20),
  service_areas: z.array(z.string().trim().min(2).max(60)).max(20),
  portfolio_urls: z.array(z.url()).max(10),
  website: z.union([z.url(), z.literal("")]),
  about: z.string().trim().max(2000),
  accept_terms: z.literal(true),
});
export type VendorApplicationInput = z.infer<typeof vendorApplicationSchema>;

/** Splits a free-text list (one per line or comma separated). */
export function splitList(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Maps database exception text to a stable translation key. */
export function dbErrorKey(message: string | undefined): string {
  const m = (message ?? "").toLowerCase();
  if (m.includes("duplicate key") && m.includes("slug")) return "slugTaken";
  if (m.includes("organizations_slug_check") || m.includes("slug")) return "slugInvalid";
  if (m.includes("already a member")) return "alreadyMember";
  if (m.includes("different email") || m.includes("another email")) return "inviteWrongEmail";
  if (m.includes("tax id required")) return "taxIdInvalid";
  if (m.includes("approve the application first")) return "approveFirst";
  if (m.includes("try later")) return "tryLater";
  if (m.includes("invalid or expired")) return "inviteExpired";
  if (m.includes("at least one owner")) return "lastOwner";
  if (m.includes("invalid tax id")) return "taxIdInvalid";
  if (m.includes("application already")) return "applicationExists";
  if (m.includes("note is required")) return "noteRequired";
  if (m.includes("workspace limit")) return "workspaceLimit";
  if (m.includes("forbidden") || m.includes("permission denied") || m.includes("only owners")) return "forbidden";
  return "generic";
}
