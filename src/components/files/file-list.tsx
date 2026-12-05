import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { removeFile } from "@/lib/actions/files";
import { FilePreview } from "./file-preview";
import { FileName } from "@/components/files/file-name";
import { formatBytes } from "@/lib/files/rules";
import { createClient } from "@/lib/supabase/server";
import { PreflightBox } from "@/components/files/preflight-box";
import { FixRequest } from "@/components/files/fix-form";
import type { Check } from "@/lib/files/preflight";
import { getUser } from "@/lib/session";

type Row = { id: string; name: string; mime: string; size: number; purpose: string; note: string | null; uploaded_by: string; org_id: string; created_at: string };

const THUMB = /^image\/(png|jpeg|webp|gif)$/;
const kindLabel = (mime: string) =>
  mime === "application/pdf" ? "PDF" : mime.startsWith("image/") ? mime.split("/")[1].replace("vnd.adobe.photoshop", "PSD").replace("svg+xml", "SVG").toUpperCase()
    : mime.startsWith("font/") ? "FONT" : mime.startsWith("video/") ? "VIDEO" : mime.startsWith("audio/") ? "AUDIO" : mime.includes("zip") ? "ZIP"
    : mime.includes("postscript") ? "AI/EPS" : mime.includes("word") ? "DOCX" : mime.includes("sheet") ? "XLSX" : mime.includes("presentation") ? "PPTX" : "TXT";

/** Files attached to an entity. Rows come through RLS, so only people allowed to see the entity get anything. */
export async function FileList({ entityType, entityId, orgNames, emptyText, fixRequests = false }: {
  entityType: string; entityId: string; orgNames?: Record<string, string>; emptyText?: string; fixRequests?: boolean;
}) {
  const t = await getTranslations("files");
  const format = await getFormatter();
  const locale = await getLocale();
  const user = await getUser();
  const supabase = await createClient();
  const { data } = await supabase.from("file_assets").select("id,name,mime,size,purpose,note,uploaded_by,org_id,created_at")
    .eq("entity_type", entityType).eq("entity_id", entityId).order("created_at", { ascending: false });
  const rows = (data ?? []) as Row[];
  if (!rows.length) return <p className="text-sm text-ink-soft">{emptyText ?? t("empty")}</p>;
  const printIds = rows.filter((f) => f.purpose === "print_file").map((f) => f.id);
  const { data: pf } = printIds.length ? await supabase.from("file_preflight").select("file_id,summary,result").in("file_id", printIds) : { data: [] };
  const checks = new Map(((pf ?? []) as { file_id: string; summary: "ok" | "warn" | "fail" | "info"; result: { checks?: Check[] } }[]).map((x) => [x.file_id, x]));
  return (
    <ul className="divide-y divide-line border-y border-line">
      {rows.map((f) => (
        <li key={f.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-3">
          {THUMB.test(f.mime)
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={`/api/files/${f.id}`} alt="" loading="lazy" className="h-11 w-11 rounded-[10px] bg-mist object-cover ring-1 ring-line" data-thumb={f.id} />
            : <span aria-hidden className="grid h-11 w-11 place-items-center rounded-[10px] bg-tunnel-tint text-[0.65rem] font-extrabold tracking-wide text-tunnel">{kindLabel(f.mime)}</span>}
          <span className="min-w-0">
            <a href={`/api/files/${f.id}`} target="_blank" rel="noopener" className="block truncate font-semibold text-ink hover:text-tunnel hover:underline"><FileName name={f.name} /></a>
            <span className="block text-sm text-ink-soft">
              {t(`purpose_${f.purpose}`)} · {formatBytes(f.size, locale)} · {format.dateTime(new Date(f.created_at), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              {orgNames?.[f.org_id] && ` · ${orgNames[f.org_id]}`}
            </span>
            {f.note && <span className="mt-0.5 block text-sm" dir="auto">{f.note}</span>}
            {checks.get(f.id) && <PreflightBox summary={checks.get(f.id)!.summary} checks={checks.get(f.id)!.result.checks ?? []} />}
            {fixRequests && f.purpose === "print_file" && <FixRequest file={f.id} />}
          </span>
          <span className="flex flex-wrap items-center justify-end gap-1">
            {(THUMB.test(f.mime) || f.mime === "application/pdf") && <FilePreview id={f.id} name={f.name} mime={f.mime} />}
            <a href={`/api/files/${f.id}?download=1`} className="rounded-full px-3 py-1.5 text-sm font-semibold text-tunnel hover:bg-tunnel-tint">{t("download")}</a>
            {user?.id === f.uploaded_by && (
              <form action={removeFile}>
                <input type="hidden" name="id" value={f.id} />
                <button className="rounded-full px-3 py-1.5 text-sm text-bad hover:bg-bad/8">{t("remove")}</button>
              </form>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
