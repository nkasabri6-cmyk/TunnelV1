"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { decideProof, type CustomerState } from "@/lib/actions/customer";
import { SubmitButton } from "@/components/ui/submit-button";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

/** Approve the proof in one tap, or ask for changes with a short note. */
export function ProofCard({ order, file, fileName }: { order: string; file: string; fileName: string }) {
  const t = useTranslations("app");
  const [state, action] = useActionState<CustomerState, FormData>(decideProof, null);
  const [changes, setChanges] = useState(false);
  return (
    <section aria-labelledby="proof" className="rounded-[24px] bg-wine p-5 text-paper sm:p-6">
      <h2 id="proof" className="text-xl font-extrabold">{t("proofTitle")}</h2>
      <p className="mt-1 text-paper/85">{t("proofBody")}</p>
      <a href={`/api/files/${file}`} target="_blank" rel="noopener" className="mt-4 inline-flex h-11 items-center rounded-full bg-paper/12 px-4 font-semibold ring-1 ring-paper/30 hover:bg-paper/20">
        {t("viewProof")}: <bdi className="ms-1">{fileName}</bdi>
      </a>
      <form action={action} className="mt-4 grid gap-3">
        <input type="hidden" name="order" value={order} /><input type="hidden" name="file" value={file} />
        {changes && (
          <label className="grid gap-1.5"><span className="font-semibold">{t("changesPlaceholder")}</span>
            <textarea name="note" required rows={3} maxLength={2000} className="rounded-[12px] border-0 bg-paper p-3 text-ink" /></label>
        )}
        <div className="flex flex-wrap gap-2">
          {changes
            ? <SubmitButton name="decision" value="changes" className="bg-paper text-wine hover:bg-cream">{t("requestChanges")}</SubmitButton>
            : <>
                <SubmitButton name="decision" value="approved" className="bg-paper text-wine hover:bg-cream">{t("approveProof")}</SubmitButton>
                <Button type="button" variant="ghost" className="text-paper hover:bg-paper/10" onClick={() => setChanges(true)}>{t("requestChanges")}</Button>
              </>}
        </div>
        {state?.error && <Notice tone="bad">{state.error === "note" ? t("changesPlaceholder") : state.error}</Notice>}
      </form>
    </section>
  );
}
