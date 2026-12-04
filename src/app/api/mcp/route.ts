import { mcpGet, mcpPost } from "@/lib/mcp/handler";

export const dynamic = "force-dynamic";
/** MCP endpoint; the access key goes in `Authorization: Bearer tnl_…`. */
export const POST = (req: Request) => mcpPost(req);
export const GET = mcpGet;
