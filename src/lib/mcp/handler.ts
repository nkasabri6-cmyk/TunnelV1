import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { MCP_TOOLS } from "./tools";

/**
 * Minimal MCP server over Streamable HTTP (JSON responses, no sessions): initialize, tools/list, tools/call, ping.
 * The access key is the only credential; every tool call goes through the database's mcp_call, which checks the key,
 * runs as its creator and logs the call.
 */
const PROTOCOL = "2025-06-18";
type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const reply = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export function keyFrom(req: Request, pathKey?: string) {
  const h = req.headers.get("authorization") ?? "";
  const k = h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : pathKey ?? "";
  return /^tnl_[a-f0-9]{64}$/.test(k) ? k : null;
}

async function call(key: string, tool: string, args: unknown) {
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return sb.rpc("mcp_call", { p_token: key, p_tool: tool, p_args: args ?? {} });
}

async function handle(msg: Rpc, key: string) {
  switch (msg.method) {
    case "initialize":
      return reply(msg.id, { protocolVersion: PROTOCOL, capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "tunnel", title: "TUNNEL", version: "1.0.0" },
        instructions: "Tools for one TUNNEL workspace (Israeli marketing, print and creative marketplace + business OS). Money is in ILS including VAT. Status changes are requests that a person approves in TUNNEL." });
    case "ping": return reply(msg.id, {});
    case "tools/list": {
      // show only what this key may use
      const { data, error } = await call(key, "workspace_summary", {});
      if (error) return fail(msg.id, -32001, "invalid key");
      void data;
      return reply(msg.id, { tools: MCP_TOOLS.map(({ scope: _s, ...t }) => t) });
    }
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      if (!MCP_TOOLS.some((t) => t.name === name)) return fail(msg.id, -32602, "unknown tool");
      const { data, error } = await call(key, name, msg.params?.arguments ?? {});
      if (error) return fail(msg.id, -32001, error.message.includes("rate") ? "rate limited" : "invalid key");
      const err = data && typeof data === "object" && !Array.isArray(data) && "error" in data ? String((data as { error: unknown }).error) : null;
      return reply(msg.id, { content: [{ type: "text", text: err ?? JSON.stringify(data) }], ...(err ? { isError: true } : { structuredContent: Array.isArray(data) ? { items: data } : data }) });
    }
    default:
      if (msg.method?.startsWith("notifications/")) return null;
      return fail(msg.id, -32601, "method not found");
  }
}

export async function mcpPost(req: Request, pathKey?: string) {
  const key = keyFrom(req, pathKey);
  if (!key) return Response.json(fail(null, -32001, "missing or malformed key"), { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  let body: Rpc | Rpc[];
  try { body = await req.json(); } catch { return Response.json(fail(null, -32700, "parse error"), { status: 400 }); }
  const batch = Array.isArray(body) ? body.slice(0, 20) : [body];
  const out = (await Promise.all(batch.map((m) => handle(m, key)))).filter(Boolean);
  if (!out.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? out : out[0], { headers: { "Cache-Control": "no-store" } });
}

export const mcpGet = () => new Response("TUNNEL MCP endpoint — POST JSON-RPC with your access key.", { status: 405, headers: { Allow: "POST" } });
