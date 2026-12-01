import { z } from "zod";
import { offeringConfigSchema } from "./pricing";

const translation = z.object({ title: z.string().trim().max(140).optional(), summary: z.string().trim().max(300).optional() });
export const offeringInput = z.object({
  id: z.uuid(),
  title: z.string().trim().min(2).max(140),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/),
  summary: z.string().trim().max(300),
  description: z.string().trim().max(8000),
  category_id: z.uuid(),
  kind: z.enum(["physical", "digital", "custom", "service", "package", "subscription"]),
  lead_time_days: z.number().int().min(1).max(365),
  fulfillment: z.object({ pickup: z.boolean(), shipping: z.boolean(), digital: z.boolean() }),
  shipping_fee: z.number().int().min(0).max(10000000),
  translations: z.object({ ar: translation.optional(), en: translation.optional() }),
  config: offeringConfigSchema,
});
export type OfferingInput = z.infer<typeof offeringInput>;
