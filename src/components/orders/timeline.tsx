import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { shekel } from "@/lib/domain/pricing";
import { FileName } from "@/components/files/file-name";

export type OrderEvent = { id: string; to_status: string | null; note: string | null; created_at: string };

/** Order history: status changes, files and proof decisions, oldest first. Shared by the customer and business views. */
export async function OrderTimeline({ events, tone = "blue", hideEvidence = false }: { events: OrderEvent[]; tone?: "blue" | "wine"; hideEvidence?: boolean }) {
  const [t, tf, ta, tw, tp, format, locale, tst, tb] = await Promise.all([getTranslations("orders"), getTranslations("files"), getTranslations("app"), getTranslations("work"), getTranslations("pay"), getFormatter(), getLocale(), getTranslations("stages"), getTranslations("brandCenter")]);
  const tbi = await getTranslations("briefInfo");
  // the customer of an outdoor order sees installation photos only after the company approves them (Files section), not as raw upload events
  const list = [...events].filter((e) => !(hideEvidence && e.note?.startsWith("file:evidence:"))).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const split = (note: string) => { const [, kind, ...rest] = note.split(":"); return { kind, rest: rest.join(":") }; };
  return (
    <ol className={`grid gap-3 border-s-2 ps-5 ${tone === "wine" ? "border-wine" : "border-tunnel"}`}>
      {list.map((e) => {
        let body: React.ReactNode = e.note ? <p className="whitespace-pre-line">{e.note}</p> : null;
        if (e.note?.startsWith("file:fix_requested:")) {
          const [head, ...note] = e.note.split("\n");
          body = <p><span className="font-semibold">{tf("event_fix_requested")}</span> <FileName name={head.slice(19)} />{note.length > 0 && <span className="block whitespace-pre-line" dir="auto">{note.join("\n")}</span>}</p>;
        } else if (e.note?.startsWith("brief:info_requested:")) {
          const [, ...note] = e.note.split("\n");
          body = <p><span className="font-semibold">{tbi("evInfo")}</span>{note.length > 0 && <span className="block whitespace-pre-line" dir="auto">{note.join("\n")}</span>}</p>;
        } else if (e.note === "brief:updated") {
          body = <p className="font-semibold">{tbi("evUpdated")}</p>;
        } else if (e.note?.startsWith("file:")) {
          const { kind, rest } = split(e.note);
          body = <p><span className="font-semibold">{tf(`event_${kind}`)}</span> <FileName name={rest} /></p>;
        } else if (e.note?.startsWith("stage:")) {
          const [head, ...note] = e.note.split("\n");
          body = <p><span className="font-semibold">{tst("movedTo", { stage: tst(`s_${head.slice(6)}`) })}</span>{note.length > 0 && <span className="block whitespace-pre-line" dir="auto">{note.join("\n")}</span>}</p>;
        } else if (e.note?.startsWith("brand_files:")) {
          body = <p className="font-semibold">{tb("evShared", { n: Number(e.note.slice(12)) || 0 })}</p>;
        } else if (e.note === "work:started") {
          body = <p className="font-semibold">{tw("eventStarted")}</p>;
        } else if (e.note?.startsWith("payment:")) {
          const { kind, rest } = split(e.note);
          const amount = Number(rest.split(":").pop());
          body = <p className="font-semibold">{tp(`ev_${kind}`)}{Number.isFinite(amount) && amount > 0 && <> · <span dir="ltr">{shekel(amount, locale)}</span></>}</p>;
        } else if (e.note?.startsWith("proof:")) {
          const { kind, rest } = split(e.note);
          const [file, ...note] = rest.split("\n");
          body = <p><span className="font-semibold">{kind === "approved" ? ta("proofApproved") : ta("proofChanges")}</span> <FileName name={file} />{note.length > 0 && <span className="block whitespace-pre-line">{note.join("\n")}</span>}</p>;
        }
        return (
          <li key={e.id}>
            <p className="text-sm text-ink-soft">{format.dateTime(new Date(e.created_at), { dateStyle: "medium", timeStyle: "short" })}</p>
            {e.to_status && !e.note?.startsWith("payment:") && <p className="font-semibold">{t(`status_${e.to_status}`)}</p>}
            {body}
          </li>
        );
      })}
    </ol>
  );
}
