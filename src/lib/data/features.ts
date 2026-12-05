import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** Database features that arrive with migrations not yet applied everywhere (Production waits for approval). Never show a screen that cannot work. */
export const hasPromotions = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("promotions").select("id").limit(1);
  return !error;
});

export const hasBooking = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("booking_blocks").select("id").limit(1);
  return !error;
});

export const hasApplications = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.rpc("business_invite_info", { p_token: "" });
  return !error;
});

export const hasOutdoor = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("outdoor_site_types").select("key").limit(1);
  return !error;
});

export const hasEmailCenter = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("email_templates").select("key").limit(1);
  return !error;
});

/** Payment engine present and a provider allowed (demo: the test provider). Production stays off until approved. */
export const hasPayments = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("payments").select("id").limit(1);
  if (error) return false;
  const { data } = await supabase.from("feature_flags").select("enabled").eq("key", "payments.test").maybeSingle();
  return !!data?.enabled;
});

export const hasStoreManager = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("store_packages").select("id").limit(1);
  return !error;
});

export const hasCampaigns = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("buyer_campaigns").select("id").limit(1);
  return !error;
});

/** M33: bundles to cart, availability, policies, customer stats, admin store quality. */
export const hasStoreComplete = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("vendor_pages").select("availability").limit(1);
  return !error;
});

/** M35: disputes, credit-note tracking, reconciliation, finance report. */
export const hasDisputes = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("payment_disputes").select("id").limit(1);
  return !error;
});

/** M36: AI connections (MCP) and the Integration Center. */
export const hasAiConnections = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("api_tokens").select("id").limit(1);
  return !error;
});

/** M37: store typeface choice. */
export const hasStoreFont = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("vendor_pages").select("font").limit(1);
  return !error;
});

/** M38: Marketing & Social center. */
export const hasSocialCenter = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("social_posts").select("id").limit(1);
  return !error;
});

/** M39: Creative Network. */
export const hasCreativeNetwork = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("org_follows").select("org_id").limit(1);
  return !error;
});

/** M41: Operations (jobs, resources, workload) and media kits. */
export const hasOperations = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").select("id").limit(1);
  return !error;
});

/** M42: Finance center (collection, bills, recurring, budgets, cash flow, reports). */
export const hasFinanceCenter = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("bills").select("id").limit(1);
  return !error;
});

/** M43: Client center (pipeline, contracts, service plans, portal, client reports). */
export const hasClientCenter = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("deals").select("id").limit(1);
  return !error;
});

/** M44: order stages per field. */
export const hasOrderStages = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("order_flow_stages").select("key").limit(1);
  return !error;
});

/** M45: Super Admin people/business/categories/terms/audit screens. */
export const hasSuperAdmin = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").select("suspended_at").limit(1);
  return !error;
});

/** M46: versions and revision rounds on orders. */
export const hasVersions = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("offerings").select("revisions").limit(1);
  return !error;
});

/** M47: monthly service packages with structured terms. */
export const hasPackages = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("offerings").select("package_terms").limit(1);
  return !error;
});

/** M48 trust and safety: reports, moderation queue, conversation blocking. Signed-in people only. */
export const hasTrust = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("conversation_blocks").select("org_id").limit(1);
  return !error;
});

/** M49 automatic outdoor reminders. */
export const hasOutdoorReminders = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("outdoor_reminder_settings").select("org_id").limit(1);
  return !error;
});

/** M51 brand center (own brand, brand files, sharing on orders) and review photos. */
export const hasBrandCenter = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("brand_file_shares").select("order_id").limit(1);
  return !error;
});

/** M52 internal team chat. */
export const hasTeamChat = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("team_channels").select("id").limit(1);
  return !error;
});

/** M53 project milestones with payments. */
export const hasMilestones = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("project_milestones").select("id").limit(1);
  return !error;
});

/** M57 lead forms, UTM and conversions. */
export const hasLeadForms = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("lead_forms").select("id").limit(1);
  return !error;
});

/** M63: internal approvals, automations and usage rights. */
export const hasOpsSuite = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("approval_requests").select("id", { head: true, count: "exact" }).limit(1);
  return !error;
});

/** M64: project budgets (planned vs actual). */
export const hasBudgets = cache(async () => {
  const supabase = await createClient();
  const { error } = await supabase.from("project_budget_lines").select("id", { head: true, count: "exact" }).limit(1);
  return !error;
});
