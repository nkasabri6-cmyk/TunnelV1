import { SUPABASE_URL } from "@/lib/supabase/env";

export type PortfolioItem = {
  id: string; org_id: string; title: string; description: string | null; category_id: string | null; client_name: string | null;
  year: number | null; images: string[]; published: boolean; sort: number; created_at: string;
};

/** Public URL of a portfolio image (the bucket is public; paths are "<org_id>/<uuid>.<ext>"). */
export const portfolioUrl = (path: string) => (path.startsWith("/") ? path : `${SUPABASE_URL}/storage/v1/object/public/portfolio/${path}`);
