import type { BusinessType } from "./validation";

/**
 * Workspace navigation. Only modules that are actually built are listed here.
 * `requires` is a permission key enforced again by RLS on the server.
 */
export type ModuleKey =
  | "overview" | "clients" | "projects" | "tasks" | "documents" | "finance"
  | "orders" | "requests" | "catalog" | "team" | "sell" | "settings" | "messages" | "support" | "portfolio" | "promotions" | "outdoor" | "store" | "purchasing" | "integrations" | "social";
export type ModuleGroup = "work" | "business" | "market" | "admin";
/** `requires`: any one of these permissions grants the module (RLS still decides what rows are visible). */
export type WorkspaceModule = { key: ModuleKey; href: string; group: ModuleGroup; requires?: string[] };

export const WORKSPACE_MODULES: WorkspaceModule[] = [
  { key: "overview", href: "", group: "work" },
  { key: "tasks", href: "/tasks", group: "work" },
  { key: "messages", href: "/messages", group: "work" },
  { key: "projects", href: "/projects", group: "work", requires: ["projects.view", "projects.view_all", "projects.manage"] },
  { key: "social", href: "/social", group: "work", requires: ["social.view", "social.publish"] },
  { key: "clients", href: "/clients", group: "business", requires: ["clients.view"] },
  { key: "documents", href: "/documents", group: "business", requires: ["orders.view", "finance.view"] },
  { key: "finance", href: "/finance", group: "business", requires: ["finance.view"] },
  { key: "orders", href: "/orders", group: "market", requires: ["orders.view", "orders.purchase"] },
  { key: "requests", href: "/requests", group: "market", requires: ["orders.view", "orders.purchase"] },
  { key: "purchasing", href: "/purchasing", group: "business", requires: ["orders.purchase"] },
  { key: "outdoor", href: "/outdoor", group: "market", requires: ["catalog.manage", "orders.view"] },
  { key: "store", href: "/store", group: "market", requires: ["vendor.manage", "catalog.manage"] },
  { key: "catalog", href: "/catalog", group: "market", requires: ["catalog.manage"] },
  { key: "portfolio", href: "/portfolio", group: "market", requires: ["catalog.manage"] },
  { key: "promotions", href: "/promotions", group: "market", requires: ["catalog.manage"] },
  { key: "sell", href: "/sell", group: "market", requires: ["vendor.manage"] },
  { key: "team", href: "/team", group: "admin", requires: ["members.view"] },
  { key: "integrations", href: "/integrations", group: "admin", requires: ["integrations.manage"] },
  { key: "settings", href: "/settings", group: "admin", requires: ["org.manage"] },
  { key: "support", href: "/support", group: "admin" },
];

export const canOpen = (m: WorkspaceModule, can: (p: string) => boolean) => !m.requires || m.requires.some(can);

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
  outdoor_media: ["doohIntegrations", "contracts", "landowners"],
  content_creator: ["mediaKit", "collabs", "briefs", "finance"],
  other: ["crm", "projects", "orders"],
};

/** Planned items that now exist as real modules (hidden from the "coming" list). */
export const BUILT_PLANNED = ["crm", "projects", "finance", "leads", "orders", "catalog", "briefs"];
