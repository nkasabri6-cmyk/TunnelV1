import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Opens a file through a short-lived signed link (5 minutes). Access is decided by the database:
 * the registry row is only visible to people allowed to see the order / project / ticket / conversation.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const supabase = await createClient();
  const { data: file } = await supabase.from("file_assets").select("path,name").eq("id", id).maybeSingle();
  if (!file) return new NextResponse("Not found", { status: 404 });
  const download = req.nextUrl.searchParams.get("download") === "1";
  const { data } = await supabase.storage.from("files").createSignedUrl(file.path, 300, download ? { download: file.name } : undefined);
  if (!data) return new NextResponse("Not found", { status: 404 });
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}
