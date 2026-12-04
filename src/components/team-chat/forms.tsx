"use client";
import { useActionState, useRef, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { ChatState } from "@/lib/actions/team-chat";
import { sendTeamMessage } from "@/lib/actions/team-chat";
import { Button } from "@/components/ui/button";

/** Message box: Enter sends, Shift+Enter makes a new line. */
export function TeamComposer({ channel }: { channel: string }) {
  const t = useTranslations("teamChat");
  const [state, run, pending] = useActionState<ChatState, FormData>(sendTeamMessage, null);
  const [, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const send = () => { if (!form.current) return; const fd = new FormData(form.current); start(async () => { run(fd); }); form.current.reset(); };
  return (
    <form ref={form} className="flex flex-wrap items-end gap-2" data-testid="team-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <input type="hidden" name="channel" value={channel} />
      <textarea name="body" rows={1} required maxLength={4000} aria-label={t("message")} placeholder={t("message")}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
        className="min-h-11 min-w-0 flex-1 resize-y rounded-[14px] border border-line bg-paper px-3 py-2.5" />
      <Button type="submit" disabled={pending} aria-busy={pending}>{t("send")}</Button>
      {state?.error && <span role="status" className="text-sm font-semibold text-bad">{t(`e_${state.error}`)}</span>}
    </form>
  );
}

export function ChatForm({ action, children, submit }: { action: (s: ChatState, f: FormData) => Promise<ChatState>; children: React.ReactNode; submit: string }) {
  const t = useTranslations("teamChat");
  const [state, run, pending] = useActionState<ChatState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" variant="quiet" disabled={pending}>{submit}</Button>
        {state?.error && <span role="status" className="text-sm font-semibold text-bad">{t(`e_${state.error}`)}</span>}
      </div>
    </form>
  );
}
