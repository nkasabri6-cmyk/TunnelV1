/**
 * Payment provider adapter. TUNNEL never holds customer money: a real provider either charges on the business's
 * own merchant account or splits the payment at the provider (marketplace mode). Nothing here is connected until
 * its credentials are set AND a live connection test succeeds — status comes from `providerStatus`, never from
 * "credentials saved".
 */
export type CheckoutRequest = { orderId: string; orderNumber: string; amount: number /* agorot incl. VAT */; currency: "ILS"; customerEmail?: string; successUrl: string; cancelUrl: string; idempotencyKey: string };
export type CheckoutResult = { kind: "redirect"; url: string; providerRef: string } | { kind: "error"; code: string };
export type ProviderEvent = { type: "payment.succeeded" | "payment.failed" | "refund.succeeded"; providerRef: string; orderId: string; amount: number; at: string };

export interface PaymentProvider {
  key: ProviderKey;
  /** Env vars the server needs; values are never sent to the browser. */
  requiredEnv: readonly string[];
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  /** Verify the provider's signature and parse the event; null when the signature is wrong. */
  verifyWebhook(headers: Headers, rawBody: string): Promise<ProviderEvent | null>;
  refund(providerRef: string, amount: number, idempotencyKey: string): Promise<{ ok: true } | { ok: false; code: string }>;
  /** A real call to the provider that proves the credentials work (no charge). */
  testConnection(): Promise<{ ok: true } | { ok: false; code: string }>;
}

// the candidates compared in docs/RESEARCH.md (tracker 22.23)
export const PROVIDERS = ["grow", "payme", "rapyd", "bluesnap"] as const;
export type ProviderKey = (typeof PROVIDERS)[number];

/** What each candidate is expected to need (names to confirm against each provider's docs before building). */
export const PROVIDER_ENV: Record<ProviderKey, readonly string[]> = {
  grow: ["GROW_API_KEY", "GROW_USER_ID", "GROW_WEBHOOK_SECRET"],
  payme: ["PAYME_SELLER_ID", "PAYME_API_KEY", "PAYME_WEBHOOK_SECRET"],
  rapyd: ["RAPYD_ACCESS_KEY", "RAPYD_SECRET_KEY"],
  bluesnap: ["BLUESNAP_API_USER", "BLUESNAP_API_PASSWORD"],
};

export type ProviderStatus = "not_configured" | "configured_untested" | "connected" | "failed";

/**
 * Status for the integration page. "configured_untested" when env vars exist but no successful test is recorded;
 * "connected" only with a recorded successful test.
 */
export function providerStatus(key: ProviderKey, env: Record<string, string | undefined>, lastTest: { ok: boolean } | null): ProviderStatus {
  const configured = PROVIDER_ENV[key].every((k) => (env[k] ?? "").trim().length > 0);
  if (!configured) return "not_configured";
  if (!lastTest) return "configured_untested";
  return lastTest.ok ? "connected" : "failed";
}

/** No real provider implementation ships yet: every key resolves to null until one is built and tested. */
export function getProvider(key: ProviderKey | null | undefined): PaymentProvider | null {
  void key;
  return null;
}
