import { mcpGet, mcpPost } from "@/lib/mcp/handler";

export const dynamic = "force-dynamic";
/** Same endpoint with the key in the URL, for MCP clients that cannot send headers (e.g. connector URLs). */
export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  return mcpPost(req, (await params).key);
}
export const GET = mcpGet;
