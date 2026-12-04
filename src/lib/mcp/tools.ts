/** MCP tools TUNNEL exposes to a workspace's own Claude / ChatGPT. Execution and permissions live in the database (mcp_call). */
export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown>; annotations: { readOnlyHint: boolean; destructiveHint?: boolean; title: string }; scope: "read" | "act" };

const str = (description: string) => ({ type: "string", description });
const limit = { type: "integer", minimum: 1, maximum: 50, description: "How many to return (default 20)" };
const ORDER_STATUS = ["pending_vendor", "accepted", "in_production", "ready", "shipped", "delivered", "completed", "declined", "cancelled"];

export const MCP_TOOLS: McpTool[] = [
  { name: "workspace_summary", scope: "read", description: "Today's picture of this TUNNEL workspace: orders waiting for the business, open purchases, open and overdue tasks, actions waiting for approval.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, title: "Workspace summary" } },
  { name: "list_orders", scope: "read", description: "Recent marketplace orders of this workspace — as the selling business or as the buyer — with status, payment status, total (ILS incl. VAT) and items.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ORDER_STATUS }, limit }, additionalProperties: false }, annotations: { readOnlyHint: true, title: "List orders" } },
  { name: "get_order", scope: "read", description: "Full detail of one order by its number (e.g. TN-1234): items with the customer's choices and brief, money, and status history.",
    inputSchema: { type: "object", properties: { number: str("Order number, e.g. TN-1234") }, required: ["number"], additionalProperties: false }, annotations: { readOnlyHint: true, title: "Get order" } },
  { name: "list_tasks", scope: "read", description: "Tasks in this workspace that the key's owner can see, soonest due first.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["todo", "in_progress", "review", "done"] }, limit }, additionalProperties: false }, annotations: { readOnlyHint: true, title: "List tasks" } },
  { name: "list_quote_requests", scope: "read", description: "Quote requests this workspace sent or received, with the customer's brief and budget.",
    inputSchema: { type: "object", properties: { limit }, additionalProperties: false }, annotations: { readOnlyHint: true, title: "List quote requests" } },
  { name: "create_task", scope: "act", description: "Create a task in this workspace (needs an 'act' key and permission to manage projects).",
    inputSchema: { type: "object", properties: { title: str("What needs doing"), description: str("Details"), priority: { type: "string", enum: ["low", "normal", "high", "urgent"] }, due_date: { type: "string", format: "date" } }, required: ["title"], additionalProperties: false },
    annotations: { readOnlyHint: false, title: "Create task" } },
  { name: "request_order_status", scope: "act", description: "Ask to move one of this business's orders to a new status. It is NOT applied immediately: a person approves it in TUNNEL first.",
    inputSchema: { type: "object", properties: { number: str("Order number"), status: { type: "string", enum: ["accepted", "in_production", "ready", "shipped", "delivered", "completed", "declined"] }, note: str("Short reason shown to the customer") }, required: ["number", "status"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, title: "Request order status change" } },
];
