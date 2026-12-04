import type { ComponentProps } from "react";

type Variant = "primary" | "accent" | "quiet" | "ghost" | "danger" | "inverse";
const base =
  "inline-flex items-center justify-center gap-2 font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55 select-none";
const sizes = { lg: "h-13 px-7 rounded-full text-[1.05rem]", md: "h-11 px-5 rounded-[var(--radius-chip)] text-[0.95rem]", sm: "h-9 px-4 rounded-[var(--radius-chip)] text-sm" };
const variants: Record<Variant, string> = {
  primary: "bg-tunnel text-paper hover:bg-tunnel-deep",
  accent: "bg-accent text-on-accent hover:brightness-95",
  quiet: "bg-paper text-ink ring-1 ring-line hover:ring-ink",
  ghost: "text-ink hover:bg-ink/5",
  danger: "text-bad hover:bg-bad/8",
  inverse: "bg-paper text-tunnel hover:bg-white",
};

export function buttonClass(variant: Variant = "primary", size: keyof typeof sizes = "md", extra = "") {
  return `${base} ${sizes[size]} ${variants[variant]} ${extra}`;
}

export function Button({
  variant = "primary", size = "md", className = "", ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: keyof typeof sizes }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}
