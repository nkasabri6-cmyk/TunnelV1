import type { BusinessType } from "./validation";

/**
 * Workspace navigation. Only modules that are actually built are listed here.
 * `requires` is a permission key enforced again by RLS on the server.
 */
export type ModuleKey = "overview" | "orders" | "requests" | "catalog" | "team" | "sell" | "settings";
export type WorkspaceModule = { key: ModuleKey; href: string; requires?: string; vendorOnly?: boolean };

export const WORKSPACE_MODULES: WorkspaceModule[] = [
  { key: "overview", href: "" },
  { key: "orders", href: "/orders", requires: "orders.view" },
  { key: "requests", href: "/requests", requires: "orders.view" },
  { key: "catalog", href: "/catalog", requires: "catalog.manage" },
  { key: "team", href: "/team", requires: "members.view" },
  { key: "sell", href: "/sell", requires: "vendor.manage" },
  { key: "settings", href: "/settings", requires: "org.manage" },
];

/** Roadmap modules per business type (section 13 of the brief) — shown on the dashboard as planned, never as live. */
export const PLANNED_MODULES: Record<BusinessType, string[]> = {
  customer: ["orders", "brand", "social", "projects"],
  ad_agency: ["crm", "projects", "campaigns", "social", "finance"],
  print_house: ["printEngine", "production", "orders", "inventory", "shipping"],
  graphic_designer: ["briefs", "projects", "approvals", "crm"],
  social_manager: ["social", "approvals", "reports", "brand"],
  photographer: ["shootDays", "equipment", "deliverables", "crm"],
  production_company: ["shootDays", "equipment", "projects", "finance"],
  influencer: ["mediaKit", "collabs", "contracts", "finance"],
  signage: ["measurements", "installations", "production", "orders"],
  events: ["events", "suppliers", "projects", "finance"],
  digital_marketing: ["campaigns", "leads", "reports", "social"],
  web_studio: ["projects", "briefs", "crm", "finance"],
  promo_products: ["catalog", "orders", "inventory", "shipping"],
  copywriting: ["briefs", "projects", "crm"],
  other: ["crm", "projects", "orders"],
};
