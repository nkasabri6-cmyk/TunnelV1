"use client";
import { useActionState, useOptimistic, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { toggleFollow, toggleLike, type NetState } from "@/lib/actions/network";
import { Button } from "@/components/ui/button";
import { IconHeart } from "@/components/ui/icons";

/** Appreciate button with optimistic count; asks to sign in when signed out. */
export function LikeButton({ item, liked, count, signedIn, loginHref, compact = false }: { item: string; liked: boolean; count: number; signedIn: boolean; loginHref: string; compact?: boolean }) {
  const t = useTranslations("network");
  const [state, set] = useOptimistic({ liked, count });
  const [pending, start] = useTransition();
  if (!signedIn) return <Link href={loginHref} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-line hover:ring-ink" title={t("signInTo")}><IconHeart className="size-4" aria-hidden />{count}<span className="sr-only"> · {t("signInTo")}</span></Link>;
  return (
    <button type="button" aria-pressed={state.liked} disabled={pending} data-like={item}
      onClick={() => start(async () => { set({ liked: !state.liked, count: state.count + (state.liked ? -1 : 1) }); await toggleLike(item, !state.liked); })}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${state.liked ? "bg-wine text-paper" : "ring-1 ring-line hover:ring-ink"}`}>
      <IconHeart className="size-4" />{compact ? state.count : <>{state.liked ? t("liked") : t("like")} · {state.count}</>}
    </button>
  );
}

export function FollowButton({ org, following, signedIn, loginHref }: { org: string; following: boolean; signedIn: boolean; loginHref: string }) {
  const t = useTranslations("network");
  const [on, set] = useOptimistic(following);
  const [pending, start] = useTransition();
  if (!signedIn) return <Link href={loginHref} className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-sm font-semibold text-paper">{t("follow")}</Link>;
  return (
    <button type="button" aria-pressed={on} disabled={pending} data-follow={org}
      onClick={() => start(async () => { set(!on); await toggleFollow(org, !on); })}
      className={`inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold ${on ? "ring-1 ring-line" : "bg-ink text-paper"}`}>{on ? t("unfollow") : t("follow")}</button>
  );
}

/** Generic small action form for the network (save, comment, credits). */
export function NetForm({ action, children, submit, className = "grid gap-2", variant = "quiet", size = "sm", testId }: {
  action: (s: NetState, f: FormData) => Promise<NetState>; children?: React.ReactNode; submit: string; className?: string; variant?: "primary" | "quiet" | "ghost"; size?: "sm" | "md"; testId?: string;
}) {
  const t = useTranslations("network");
  const [state, run, pending] = useActionState<NetState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(state.ok!)}</span>}
      </div>
    </form>
  );
}
