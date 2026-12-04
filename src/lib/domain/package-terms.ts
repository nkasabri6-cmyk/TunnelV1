/** Terms of a monthly service package (M47). The ad budget is never part of the price. */
export type PackageTerms = {
  items: { label: string; qty: number }[];
  min_months?: number;
  notice_days?: number;
  extras?: string;
  ad_budget?: "none" | "required" | "optional";
  ad_budget_note?: string;
};
